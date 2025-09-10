# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

### Development
- `npm run dev` - Start development server with Turbopack at http://localhost:3000
- `npm run build` - Build production application with Turbopack
- `npm run start` - Start production server
- `npm run lint` - Run ESLint for code linting

### Testing
No test framework is currently configured. When adding tests, install and configure Jest or Vitest first.

## Architecture

This is a Next.js 15.5.2 application using:
- **App Router** - Pages and layouts are in `src/app/`
- **TypeScript** - Strict mode enabled with path alias `@/*` → `./src/*`
- **Tailwind CSS v4** - Configured via PostCSS, no traditional config file
- **Turbopack** - Rust-based bundler enabled by default in dev and build scripts

### Key Patterns
1. **File-based routing** - Routes correspond to file structure in `src/app/`
2. **Server Components by default** - Add `'use client'` directive only when needed
3. **Layout system** - `layout.tsx` wraps child routes automatically
4. **CSS approach** - Tailwind utilities with CSS custom properties for theming in `globals.css`

### Project Structure
```
src/app/
  ├── layout.tsx    # Root layout with html/body tags and font configuration
  ├── page.tsx      # Home page route (/)
  └── globals.css   # Global styles with Tailwind directives and CSS variables
```

## Important Configuration

### TypeScript
- Configured for Next.js with strict mode
- Import alias: `@/` maps to `src/` directory
- Use `@/app/...` for importing from app directory

### Tailwind CSS v4
- No `tailwind.config.js` file - uses new v4 architecture
- Configure through PostCSS or CSS directly
- Dark mode supported via CSS custom properties

### Next.js
- Image optimization: Use `next/image` component
- Font optimization: Geist font family configured in root layout
- Metadata API: Configure SEO in layout.tsx or page.tsx files