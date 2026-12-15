
  # Documentation site layout

  This is a code bundle for Documentation site layout. The original project is available at https://www.figma.com/design/HvCqncYEe3wp68w8St0mCt/Documentation-site-layout.

  ## Running the code

  Run `npm i` to install the dependencies.

  Run `npm run dev` to start the development server.

  ## Storybook

  Component pages can embed stories. The URL is chosen in this order:

  1. The site-wide Storybook URL an admin saves in Settings (`/admin`). It is stored in the Supabase `site_settings` table (`key = storybook_url`) and applies to every visitor. Only admins can change it.
  2. `VITE_STORYBOOK_URL`, an optional absolute `http` or `https` origin with no trailing slash. See `.env.example`.
  3. `http://localhost:6006` while running the Vite dev server. Production never uses that fallback.

  If none of those is set in a production build, the embed is hidden and a short message is shown instead of an empty frame.

  `npm run storybook` starts Storybook on port 6006. `npm run build` (and `npx vite build`) also writes a static Storybook into `dist/storybook`. The Cloudflare deploy copies `dist/` under `/ds-documentation-site/`, so that build is served at [https://jamesscaglione.com/ds-documentation-site/storybook/](https://jamesscaglione.com/ds-documentation-site/storybook/). After the `site_settings` migration is applied, an admin sets that URL in Settings. Until then, production embeds stay hidden.
  