# miniServerNodejs

Preview one local file in your browser with Node.js. The server listens on `127.0.0.1` and uses only built-in modules.

## Start a preview

Run the interactive prompts with [Node.js](https://nodejs.org/) 18 or later.

```sh
node miniServer.js
```

Press Enter to use `index.html` in the current directory and port `3000`. Use port `0` to pick a free port. You can also supply both values directly.

```sh
node miniServer.js "my page.html" 0
```

Open the printed URL, reload after saving edits and press Ctrl+C in the terminal to stop. If the file disappears, restore it at the same path and reload.

Only `GET` and `HEAD` at `/` serve the selected file. For an HTML preview, keep local styles and scripts inline. Sibling files are unavailable. Choose a regular file, since directories and symbolic links are rejected.

## Test

```sh
node --test miniServer.test.js
```

