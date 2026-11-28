import { lazy, type ComponentType } from 'react';

/**
 * A lazy-loaded part of the app, downloaded again once if the first try fails (a weak phone signal).
 * If both fail, the error reaches the nearest error boundary, which offers Try again.
 */
export function retrying<T>(load: () => Promise<T>, waitMs = 800): () => Promise<T> {
  return () => load().catch(() => new Promise<T>((resolve, reject) => setTimeout(() => load().then(resolve, reject), waitMs)));
}

/**
 * React.lazy remembers a failed download forever. This one can be `reset()` so Try again really
 * downloads again instead of showing the same error.
 */
export function lazyRetrying<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  let Loaded = lazy(retrying(load));
  const View = (props: P) => <Loaded {...props} />;
  View.reset = () => { Loaded = lazy(retrying(load)); };
  return View;
}
