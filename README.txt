LOUIS CLUVON — CLAUDE'S HOMEPAGE / PHASE 1: HERO

These are original reference images from Claude's design export
"Homepage — 1440-html.zip", plus a hand-adapted React Hero component.

HOW TO INSTALL
1. Extract THIS archive into the root of your local louis-cluvon repository.
   It creates only NEW files:
   - frontend/src/components/HomeHero.tsx
   - frontend/src/components/HomeHero.css
   - frontend/public/media/homepage/*.webp
2. In frontend/src/App.tsx import:
   import HomeHero from "./components/HomeHero";
3. Replace only the OLD temporary <header>...LOUIS CLUVON...</header>
   in App.tsx with <HomeHero />.
4. Add id="shop" to the <section> containing "Our Collection".
5. Remove Vite's default root layout constraints in App.css and index.css:
   body must not use display:flex; #root must not have max-width or padding.
6. npm.cmd run build, then preview localhost:5173.
7. Don't commit until you verify the page visually.

The hero deliberately uses a simple functional menu; bag/account/search icons
are visual-only for now, as those features have not been built. Avoid treating
Claude's original export as production React; it embeds an unrelated mockup runtime.
