# KittyKat artwork

The [wide rooftop scene](../public/assets/rooftops.webp) and [portrait scene](../public/assets/rooftops-portrait.webp) were generated with OpenAI image generation. Both are bundled with the app and cached for offline use. The PNG originals were encoded at their original dimensions with `cwebp -q 94 -m 6 -sharp_yuv`.

## Artwork brief

A ginger-and-white kitten with a pink collar and golden bell sits on a tiled roof overlooking a Japanese hillside town at dusk. A pink paw sign glows outside a café on the left. A crescent moon and tiny stars hang over the plum and rose sky. Use crisp pixel clusters and a clear central area for the converter. For the portrait version, move the rooftops and kitten into the bottom third to leave space for the link field.

## Icons

The [cat face](../public/assets/kittykat.svg) and [paw print](../public/assets/paw.svg) are original pixel-art vectors. Run `node scripts/icons.mjs` to regenerate the PWA icons from the cat face, then rebuild the web app.
