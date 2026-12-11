---
"effect-scan": minor
---

`effect-scan init` also supports React Router 7 (framework mode, `app/root.tsx`), TanStack Start (`src/routes/__root.tsx`), both gated on `import.meta.env.DEV`, and CRA / webpack / plain HTML (`<script>` tag at the top of `<head>` in `public/index.html`, `src/index.html` or `index.html`).
