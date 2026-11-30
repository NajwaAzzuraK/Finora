"""Generate a salted owner verifier locally; never commit its output."""
from getpass import getpass
from secrets import token_bytes
from auth_store import normalize_email, password_digest

def main():
    email = normalize_email(input('Owner email: '))
    password = getpass('New Finora password (at least 14 characters): ')
    if not 14 <= len(password) <= 256:
        raise SystemExit('Password must be 14–256 characters.')
    if password != getpass('Confirm password: '):
        raise SystemExit('Passwords do not match.')
    salt = token_bytes(16)
    print('FINORA_OWNER_EMAIL=' + email)
    print('FINORA_OWNER_VERIFIER=' + salt.hex() + ':' + password_digest(password, salt).hex())
    print('Copy values into Render only. Do not share or commit the verifier.')

if __name__ == '__main__':
    main()
