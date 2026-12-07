---
name: grok-use
description: >
  Add, list, and switch Grok Build logins with the grok-use command.
  Use when the user says grok-use, wants to add an account, switch accounts,
  or asks which Grok login is active.
argument-hint: add <name> | <name> | status
---

# grok-use

Run the plugin CLI. From a shell:

```
node ${CLAUDE_PLUGIN_ROOT}/bin/grok-use.js <args>
```

After `link` has run, `grok-use <args>` is the same command.

| Command | What it does |
|---|---|
| `grok-use` | List accounts and which one is active |
| `grok-use add <name>` | Create that account and start its browser login |
| `grok-use <name>` | Make that saved login the active one |
| `grok-use shift` | Switch to the next saved login |
| `grok-use login <name>` | Sign that account in again |
| `grok-use save <name>` | Store the current live login under that name |
| `grok-use remove <name>` | Delete a saved login that is not active |

`add` and `login` print a device URL and code. Show that URL and code to the user and wait while they approve it in the browser. Do not approve it yourself.

The login files stay in the user's `.grok/accounts` directory. Never print those files, tokens, or refresh tokens, and never commit them.
