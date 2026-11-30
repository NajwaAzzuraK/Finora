"""Finora market-data adapter and private deployment API. Does not access Google Sheets."""
from datetime import datetime, timezone
import os
import math
import re
import time
from threading import Lock
from concurrent.futures import ThreadPoolExecutor
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware

_render = os.environ.get('RENDER', '').lower() == 'true' or bool(os.environ.get('RENDER_EXTERNAL_HOSTNAME')) or os.environ.get('FINORA_RENDER_FREE') == '1'
if _render:
    _hostname = os.environ.get('RENDER_EXTERNAL_HOSTNAME', '').strip()
    if (os.environ.get('FINORA_AUTH_ENABLED') != '1' or not _hostname.endswith('.onrender.com') or os.environ.get('RENDER_EXTERNAL_URL', '').rstrip('/') != 'https://' + _hostname):
        raise RuntimeError('Render requires enabled authentication and a valid Render HTTPS origin.')
_private_deploy = os.environ.get('FINORA_AUTH_ENABLED', '0').strip() == '1'
app = FastAPI(title='Finora Private Finance Workspace', docs_url=None if _private_deploy else '/docs', redoc_url=None if _private_deploy else '/redoc', openapi_url=None if _private_deploy else '/openapi.json')
_allowed_hosts = [h.strip() for h in os.environ.get('FINORA_ALLOWED_HOSTS', '127.0.0.1,localhost').split(',') if h.strip()]
if _render:
    _allowed_hosts = [_hostname]
for _internal_host in ('127.0.0.1', 'localhost', 'finora'):
    if _internal_host not in _allowed_hosts:
        _allowed_hosts.append(_internal_host)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=_allowed_hosts)
_cors_origins = [] if _private_deploy else ['http://localhost:5173', 'http://127.0.0.1:5173']
app.add_middleware(CORSMiddleware, allow_origins=_cors_origins, allow_methods=['GET'], allow_headers=[])
try:
    from .auth import router as auth_router, auth_enabled
    from .auth_store import init_db, bootstrap_render_owner
except ImportError:  # uvicorn --app-dir backend imports main as a top-level module
    from auth import router as auth_router, auth_enabled
    from auth_store import init_db, bootstrap_render_owner
app.include_router(auth_router)
if auth_enabled():
    init_db()
    if _render:
        bootstrap_render_owner()

from fastapi.responses import JSONResponse
try:
    from .auth_store import session_user as _session_user
except ImportError:
    from auth_store import session_user as _session_user

@app.middleware('http')
async def private_api_guard(request, call_next):
    path = request.url.path
    public_paths = {'/api/auth/status', '/api/auth/login', '/api/desktop-status'}
    if auth_enabled() and path.startswith('/api/') and path not in public_paths:
        token = request.cookies.get('finora_session', '')
        if _session_user(token) is None:
            return JSONResponse(status_code=401, content={'detail': 'Please sign in to access this private service.'})
    return await call_next(request)
PERIODS = {'1mo','3mo','6mo','1y','5y'}
cache = {}
lock = Lock()

@app.get('/health')
def health():
    return {'status':'ok'}

def normalize(symbol):
    symbol = symbol.strip().upper()
    if symbol == '^JKSE': return symbol
    if re.fullmatch(r'[A-Z]{4}(?:\.JK)?', symbol): return symbol[:4]+'.JK'
    raise HTTPException(400, 'Use a four-letter IDX ticker (e.g. BBCA) or ^JKSE.')

def retrieve(symbol, period):
    import yfinance as yf
    ticker = yf.Ticker(symbol)
    frame = ticker.history(period=period, interval='1d', auto_adjust=False, actions=False, timeout=15, raise_errors=True)
    if frame.empty or 'Close' not in frame: raise ValueError('No daily closing prices')
    metadata = ticker.history_metadata
    currency = metadata.get('currency')
    if currency and currency != 'IDR': raise ValueError('Unexpected currency')
    rows = {}
    for date, value in frame['Close'].items():
        value = float(value)
        if math.isfinite(value) and 1e-9 <= value <= 1e12:
            rows[date.strftime('%Y-%m-%d')] = value
    if len(rows)<2: raise ValueError('Insufficient daily prices')
    csv = 'Date,Close\n'+'\n'.join(f'{d},{v:.10f}' for d,v in sorted(rows.items()))
    return {'symbol':symbol, 'period':period, 'currency':'IDR', 'csv':csv, 'fetchedAt':datetime.now(timezone.utc).isoformat(), 'source':'Yahoo Finance / yfinance'}

def get_price_payload(symbol, period):
    key=(symbol,period)
    with lock:
        cached=cache.get(key)
        if cached and time.monotonic()-cached[0]<60:
            return cached[1]
    try:
        data=retrieve(symbol,period)
    except Exception as exc:
        print(f'Market request failed ({symbol}): {type(exc).__name__}: {exc}', flush=True)
        raise HTTPException(502, 'Market data unavailable. Check ticker, internet or provider limits. Try again later.') from exc
    with lock:
        if len(cache)>=64: cache.pop(next(iter(cache)))
        cache[key]=(time.monotonic(),data)
    return data

@app.get('/api/prices')
def prices(symbol: str, period: str='1y'):
    symbol=normalize(symbol)
    if period not in PERIODS: raise HTTPException(400, 'Unsupported period.')
    return get_price_payload(symbol,period)

# Batch endpoint used by quantitative portfolio risk analytics. Partial provider
# failures are reported per ticker so the client can identify and remove them.
@app.get('/api/risk-prices')
def risk_prices(symbols: str, period: str='1y'):
    if period not in {'6mo','1y','5y'}: raise HTTPException(400, 'Choose a 6mo, 1y or 5y history period.')
    raw=[item.strip() for item in symbols.split(',') if item.strip()]
    if not raw or len(raw)>20: raise HTTPException(400, 'Provide between 1 and 20 IDX ticker symbols.')
    normalized=[normalize(item) for item in raw]
    if len(set(normalized))!=len(normalized): raise HTTPException(400, 'Duplicate ticker symbols are not allowed.')
    def fetch_one(symbol):
        try:
            payload=get_price_payload(symbol,period)
            return {'symbol':symbol,'csv':payload['csv'],'currency':payload['currency'],'fetchedAt':payload['fetchedAt']}
        except HTTPException as exc:
            return {'symbol':symbol,'error':str(exc.detail)}
    with ThreadPoolExecutor(max_workers=4) as pool:
        results=list(pool.map(fetch_one,normalized))
    series=[item for item in results if 'csv' in item]
    errors=[{'symbol':item['symbol'],'detail':item['error']} for item in results if 'error' in item]
    if not series: raise HTTPException(502, 'No market price series could be loaded. Check ticker symbols and provider availability.')
    return {'period':period,'series':series,'errors':errors,
            'fetchedAt':datetime.now(timezone.utc).isoformat(),
            'source':'Yahoo Finance / yfinance'}

# Fundamentals are provider snapshots, not live exchange quotes or audited filings.
FUNDAMENTAL_FIELDS = ('trailingPE', 'forwardPE', 'priceToBook', 'trailingEps',
                      'returnOnEquity', 'returnOnAssets', 'debtToEquity',
                      'profitMargins', 'marketCap', 'totalRevenue', 'totalDebt',
                      'totalCash', 'trailingAnnualDividendRate', 'currentPrice',
                      'regularMarketPrice', 'previousClose', 'beta')
fundamental_cache = {}
fundamental_lock = Lock()


def finite_number(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return value if math.isfinite(value) else None


def fundamental_snapshot(symbol, info):
    if not isinstance(info, dict):
        raise ValueError('Invalid provider response')
    metrics = {key: finite_number(info.get(key)) for key in FUNDAMENTAL_FIELDS}
    if all(value is None for value in metrics.values()):
        raise ValueError('No fundamental fields returned')
    # Use rate / reference price instead of ambiguous provider dividendYield units.
    price_key = next((k for k in ('currentPrice', 'regularMarketPrice', 'previousClose')
                      if metrics[k] is not None and metrics[k] > 0), None)
    rate = metrics['trailingAnnualDividendRate']
    currency = info.get('currency')
    yield_ratio = (finite_number(rate / metrics[price_key])
                   if rate is not None and rate >= 0 and price_key and currency == 'IDR'
                   else None)
    def label(key):
        value = info.get(key)
        return value[:300] if isinstance(value, str) and value.strip() else None
    return {'symbol': symbol, 'name': label('longName') or label('shortName'),
            'sector': label('sector'), 'industry': label('industry'),
            'currency': label('currency'), 'financialCurrency': label('financialCurrency'),
            'metrics': metrics, 'trailingDividendYield': yield_ratio,
            'priceBasis': price_key, 'fetchedAt': datetime.now(timezone.utc).isoformat(),
            'source': 'Yahoo Finance / yfinance'}


@app.get('/api/fundamentals')
def fundamentals(symbol: str):
    symbol = normalize(symbol)
    if symbol == '^JKSE':
        raise HTTPException(400, 'Fundamentals require an individual company, not an index.')
    with fundamental_lock:
        if symbol in fundamental_cache and time.monotonic() - fundamental_cache[symbol][0] < 300:
            return fundamental_cache[symbol][1]
        try:
            import yfinance as yf
            result = fundamental_snapshot(symbol, yf.Ticker(symbol).get_info())
        except Exception as exc:
            print(f'Fundamental request failed ({symbol}): {type(exc).__name__}: {exc}', flush=True)
            raise HTTPException(502, 'Fundamental data unavailable. Check ticker, internet or provider limits. Try again later.') from exc
        if len(fundamental_cache) >= 64:
            fundamental_cache.pop(next(iter(fundamental_cache)))
        fundamental_cache[symbol] = (time.monotonic(), result)
        return result

# Historical distributions, not a payment or eligibility statement.
dividend_cache = {}
dividend_lock = Lock()

def dividend_snapshot(symbol, period, frame, currency):
    if frame.empty or 'Close' not in frame or 'Dividends' not in frame:
        raise ValueError('Missing history or corporate action data')
    if currency != 'IDR':
        raise ValueError('Missing or unexpected currency')
    prices, events = {}, {}
    for date, row in frame.iterrows():
        day = date.strftime('%Y-%m-%d')
        close = float(row['Close'])
        if math.isfinite(close) and close > 0:
            prices[day] = close
        amount = float(row['Dividends'])
        if not math.isfinite(amount) or amount < 0:
            raise ValueError('Invalid dividend data')
        if amount > 0:
            events[day] = events.get(day, 0) + amount
    if not prices:
        raise ValueError('No valid prices')
    first, last = min(prices), max(prices)
    return {'symbol':symbol, 'period':period, 'currency':currency,
            'firstDate':first, 'lastDate':last, 'lastClose':prices[last],
            'events':[{'date':d, 'amount':v} for d,v in sorted(events.items())],
            'fetchedAt':datetime.now(timezone.utc).isoformat(), 'source':'Yahoo Finance / yfinance'}

@app.get('/api/dividends')
def dividends(symbol: str, period: str='5y'):
    symbol = normalize(symbol)
    if symbol == '^JKSE' or period not in {'1y','5y'}:
        raise HTTPException(400, 'Choose an individual IDX stock and 1y or 5y.')
    key = (symbol, period)
    with dividend_lock:
        if key in dividend_cache and time.monotonic()-dividend_cache[key][0]<300:
            return dividend_cache[key][1]
        try:
            import yfinance as yf
            ticker = yf.Ticker(symbol)
            frame = ticker.history(period=period, interval='1d', auto_adjust=False, actions=True, timeout=15, raise_errors=True)
            result = dividend_snapshot(symbol, period, frame, ticker.history_metadata.get('currency'))
        except Exception as exc:
            print(f'Dividend request failed ({symbol}): {type(exc).__name__}: {exc}', flush=True)
            raise HTTPException(502, 'Dividend history unavailable. Check ticker, internet or provider limits.') from exc
        if len(dividend_cache)>=64:
            dividend_cache.pop(next(iter(dividend_cache)))
        dividend_cache[key]=(time.monotonic(),result)
        return result


# Desktop production mode: serve only compiled frontend assets, after API routes.
# Legacy dev mode remains unchanged. Do not bind this app to a public interface.
import os
from pathlib import Path
from fastapi.staticfiles import StaticFiles

if os.environ.get('FINORA_SERVE_UI') == '1':
    dist = Path(__file__).resolve().parent.parent / 'dist'
    if not (dist / 'index.html').is_file():
        raise RuntimeError('Finora UI has not been built. Run Start_Finora.cmd.')

    @app.get('/api/desktop-status')
    def desktop_status():
        return {'status': 'ok', 'mode': 'desktop', 'version': '6.0'}

    app.mount('/', StaticFiles(directory=str(dist), html=True), name='finora-ui')
