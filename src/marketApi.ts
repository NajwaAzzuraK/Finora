// Keep legacy Vite development mode working. Production uses same-origin API.
export const MARKET_API = import.meta.env.DEV ? 'http://127.0.0.1:8000' : ''
