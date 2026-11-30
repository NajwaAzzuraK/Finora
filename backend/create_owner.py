"""Create the one private Finora owner account; public registration is disabled."""
from getpass import getpass
from auth_store import create_owner


def main():
    print('Finora V6.0 — Create private owner account')
    email = input('Owner email: ').strip()
    password = getpass('Password (minimum 14 characters): ')
    confirm = getpass('Confirm password: ')
    if password != confirm:
        raise SystemExit('Passwords do not match.')
    try:
        create_owner(email, password)
    except Exception as exc:
        raise SystemExit(str(exc))
    print('Owner account created. Public sign-up is disabled.')

if __name__ == '__main__':
    main()
