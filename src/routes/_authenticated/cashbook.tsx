import { createFileRoute, redirect } from "@tanstack/react-router";

// This page became part of Books; old links and bookmarks still arrive there.
export const Route = createFileRoute("/_authenticated/cashbook")({
  beforeLoad: () => {
    throw redirect({ to: "/books", replace: true });
  },
});
