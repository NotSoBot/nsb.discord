# Discord reply components

With Detritus 1.0.0-rc.1, overflow menus work, expandable details appear inline, and color modals accept six-digit hex values. Discord chooses the default thumbnail size. Legacy embeds and plain text keep their details and links inline.

Once the new Detritus packages are published, update the bot's dependency and lockfile to use those versions. Run `npm ls detritus-client detritus-client-rest` to check both resolved versions, then `npm test` before deploying. The bot detects native component support at runtime.

## What to try

- Open `/info guild` or `/info user` and expand a section. Active server incidents and channel permission changes stay visible. When a user has several activities, the current activity starts expanded.
- Run `.help color` to see usage before examples and aliases. Try `/tools exif` on a video with audio to inspect streams separately.
- Run `/tools color` or `.color #6A5ACD` and choose **Pick color**. The original caller can update the same card, including choosing pure black.
- Try `.color remove` and `.gradientmap #000080 #ff8000,0.7 white` on an image. The picker reuses the original image, removal threshold and gradient positions. Gradients with two to five supported opaque colors get a picker. More complex inputs still work as typed.
- Check **Restart** in the playing track's menu. On temporary uploads that support reuploading, the menu offers **Open file** and **Make permanent**. The expiration warning and direct download stay visible.

## Quote images

Deploy `notsoapi` before the Discord bot. The renderer accepts both the old and new request formats. The new bot sends structured media, multiple embeds, forwarded messages and polls to the same renderer for `.quote`, `/fake quote`, the **Quote** message action and server reports.

Refresh the slash command registration to enable theme autocomplete on `/fake quote`. Type part of a name or type `nitro` to see all 24 gradient presets in one search. Discord limits a single list to 25 suggestions. For prefix commands, use spaces or hyphens. Try `.quote game night -theme chroma glow` or reply to a message with `.quote -theme midnight-blurple`.

Each selection applies to one image. The **Quote** message action and reports use Ash. The original violet `dusk` stays available. Use `nitro-dusk` for Discord's Dusk.

| Palette | Theme names |
| --- | --- |
| [Discord desktop defaults](https://support.discord.com/hc/en-us/articles/207260127-How-to-Change-Discord-Color-Themes-and-Customize-Appearance-Settings) | Light, Ash (quote default), Dark, Onyx |
| Other quote styles | Midnight, Dusk (Violet) |
| Light gradients | Mint Apple, Citrus Sherbert, Retro Raincloud, Hanami, Sunrise, Cotton Candy, LoFi Vibes, Desert Khaki |
| Dark gradients | Sunset, Chroma Glow, Forest, Crimson Moon, Midnight Blurple, Mars, Dusk (Nitro), Under the Sea, Retro Storm, Neon Nights, Strawberry Lemonade, Aurora, Sepia, Blurple Twilight |
| Special gradients | [Memory Lane](https://www.youtube.com/watch?v=RuP0sODSrEE) (hidden), [Vice City](https://discord.com/blog/vice-city-theme-available-in-discord) (promotion) |

The [December 2026 client](https://github.com/Discord-Datamining/Discord-Datamining/blob/3800bcc734b48530787cab5da0ecdd9c2b1acda6/current.js#L186) defines 24 gradient presets (IDs 0–23). Together with the four desktop defaults, that gives 28 Discord palettes. Fake quote also keeps Midnight and the original violet Dusk for 30 choices in total.

The `-light` flag and the slash command's `light` option still select Light. An explicit theme takes precedence. Compact mode works with every theme. The API accepts lowercase, hyphenated keys like `retro-raincloud` in `theme` and honors the legacy `light` boolean when the theme is omitted.

Quote images show the initial state of collapsibles and select menus. Overflow menus stay closed. A color picker button is visible in the message, while the picker itself lives in a separate modal. To check spoiler handling, quote a message with a spoiler image in a gallery. It should appear once, covered. Move it into a collapsed item and it should disappear entirely.

Detritus 1.0.0-rc.1 can discard layout details and thumbnail sizes. When the original message is readable, the bot can recover those fields if the author, message ID and edit timestamp still match. Saved selections and forwarded snapshots keep their captured state. Updating the client cannot restore details already lost from a snapshot.

## TagScript

Use a type 24 collapsible at the top level or inside a container. Each of its 1–10 items has a label, optional description and optional `expanded` flag. Its children follow the container rules and cannot include another collapsible.

```text
{componentjson:{"type":24,"items":[{"label":"Details","components":[{"type":10,"content":"A little more information."}]}]}}
```

Use a type 25 overflow menu in an action row or as a section accessory. Up to eight type 26 actions can be split across groups. Paginated tags accept only link actions. On a section thumbnail, `size` accepts 0 for responsive large, 1 for large, 2 for responsive medium, 3 for medium or 4 for small.

A button or menu action with a `run` script can open a picker using `color_picker: true` or an object with an RGB integer `default`. The submitted hex color is the first entry in the JSON array stored in `{get:__values}`. Discord's type 28 belongs inside a modal label, so the bot builds it when the action is pressed.

```text
{componentjson:{"type":1,"components":[{"type":25,"groups":[{"label":"Colors","components":[{"type":26,"label":"Pick a color","color_picker":{"default":6970061},"run":"{ignore:{traversejson:0|{get:__values}}}"}]}]}]}}
```
