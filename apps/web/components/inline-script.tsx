/**
 * Renders an inline script that the browser executes synchronously during HTML
 * parsing — before first paint.
 *
 * The `type` swap is the workaround from
 * `node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md`:
 * React warns in development when a render produces a `<script>` tag. Emitting
 * `text/javascript` on the server and `text/plain` on the client keeps the
 * script executable on a hard navigation while React stays quiet. That matters
 * here because both Playwright suites assert `expect(clientErrors).toEqual([])`.
 */
export function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
