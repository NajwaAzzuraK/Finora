Finora Vercel Python handler fix

This patch replaces dynamically-created handler classes with explicit
BaseHTTPRequestHandler subclasses in each api/*.py file. Vercel's
file-based Python Functions expect a top-level `handler` class that
inherits from BaseHTTPRequestHandler (or a top-level ASGI/WSGI `app`).

Install:
1. Extract this ZIP into the Finora project root.
2. Replace the matching files when prompted.
3. Run the Python syntax check shown in the ChatGPT instructions.
4. Review `git diff`, then commit and push only after the check passes.

Keep Vercel Deployment Protection enabled for All Deployments.
Keep FINORA_VERCEL_READY=1 as a Vercel environment variable only after
the protection settings have been verified.
Do not add Render/desktop auth variables to the Vercel project.
