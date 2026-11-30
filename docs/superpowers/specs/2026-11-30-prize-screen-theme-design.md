# Prize screen theme

Approved. Not built. `docs/state.md` says what is live. This spec is the light and dark look of the prize screen.

## Intent

The prize screen follows the light or dark theme of the Telegram app. Telegram already stores that choice on the account. The screen reads it. This build adds no switch and saves nothing.

## What the player sees

Light is the screen as it is now.

| Piece | Light | Dark |
| --- | --- | --- |
| Page, Telegram header, and bottom bar | `#ffffff` | `#1c1c1e` |
| Prize titles and the field text | `#000000` | `#ffffff` |
| «Сейчас», hints, «уже есть», and the placeholder | `#8e8e93` | `#8e8e93` |
| Search field and a pressed row | `#f2f2f7` | `#2c2c2e` |
| Row line | `#e5e5ea` | `#38383a` |
| «новый» | `#007aff` | `#0a84ff` |

The layout, the Russian copy, and the rows stay as they are. The maintenance text uses the same colors.

## When the theme is chosen

The page loads `telegram-web-app.js`, then a script in the head sets the theme before the body is shown. The value is `Telegram.WebApp.colorScheme`. The string `dark` selects the dark column. Every other value, including a missing WebApp, selects light. A browser tab with no Telegram theme stays light.

The same script sets the header, the page background, and the bottom bar to that column's page color. The calls that paint those three white today are replaced by this step. They do not run again with white. If Telegram rejects one of those calls, the page colors still apply.

`themeChanged` runs that same step again. Changing Telegram's theme while the screen is open updates the screen.

## What this build does not do

- A switch on the screen.
- A stored preference in Postgres, or any change to the prize API.
- Custom Telegram colors beyond light and dark. A tinted theme still gets the light column or the dark column, from `colorScheme` alone.
- A theme for chat messages. Those stay as they are.

## Tests

The page test checks both columns, the `colorScheme` read, the `themeChanged` listener, and the header, background, and bottom-bar calls. The prize API tests stay as they are.
