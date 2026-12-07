# grok-use

Add Grok Build logins on your machine and switch the active one.

Grok Build keeps a single login in `~/.grok/auth.json`. This plugin stores extra logins under `~/.grok/accounts/<name>/` and copies one of them into place when you switch. Those files stay on your machine. This repository does not contain them.

Requires Node.js 18 or newer, and the `grok` command on your PATH.

## Install

```bash
grok plugin install akhil-naidu/grok-use --trust
```

From a checkout, or right after install, put the command on your PATH:

```bash
node bin/grok-use.js link
```

`link` writes `grok-use` into `~/.grok/bin`. A new Grok session runs that link again, so the command keeps pointing at the installed plugin. `~/.grok/bin` needs to be on your PATH. The Grok installer puts it there.

## Use

```bash
grok-use                       # list accounts
grok-use add work              # create "work" and sign it in
grok-use work                  # switch to work
grok-use shift                 # switch to the next saved login
grok-use login work            # sign work in again
grok-use save personal         # store the login that is active right now
grok-use remove work           # delete a login that is not active
```

`add` and `login` print a device URL and code. Open the URL, choose that account, and confirm the code. The live login does not change until you switch.

An open Grok session picks up the new login on its next request. One account is active at a time while every window shares `~/.grok`.

Account names are lowercase letters, digits, and hyphens.
