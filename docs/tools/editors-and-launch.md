# Editors & Launch

:::{admonition} TL;DR
:class: tip
9 tools bridging to your real tools: one-click launches into VS Code, Notepad++, Sublime Text, Vim and IntelliJ IDEA, your own **custom editor profiles** (`{file}` substitution), a **terminal here** bridge (CMD / PowerShell / Bash in the file's folder) and the **default application** setter. The desktop build launches for real; the web build hands you the exact command.
:::

## The tools

| Tool | Desktop build | Web build |
| --- | --- | --- |
| Show File Properties | The full report (name, size, type, dates) | Same report |
| Open in VS Code / Notepad++ / Sublime / Vim / IntelliJ | Spawns the editor with the real on-disk path (`shell: false` — paths are never reinterpreted) | Shows the exact command to copy |
| **Custom Editor Profiles** | Runs your saved command with `{file}` substituted | Shows the substituted command |
| **Open Terminal Here** | Opens CMD / PowerShell / Bash in the file's parent directory | Shows the exact command |
| **Set Default Application** | Opens the OS default-apps settings focused on the flow | The per-OS manual steps |

## Custom editor profiles

Type a name and a command with `{file}` where the path goes (for example `nvim "{file}"`), press **Save Profile**, and the profile becomes a launch button on this window plus a card in the grid. Profiles persist locally through the settings storage.

The command runs through the desktop bridge with `shell: false` and a quote-aware tokenizer — your configuration, your machine, no shell reinterpretation.

## The default-app setter, honestly

Applications that silently force file associations are the ones you do not want. The setter opens the OS's own default-apps surface (Windows: `ms-settings:defaultapps`; GNOME: the Applications panel) and lets the OS record the choice — with the manual steps for every platform in the report either way.
