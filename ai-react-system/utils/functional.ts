export function throttle(callback: Function, limit: number) {
  let startedAt = performance.now();

  return function (...args: any[]) {
    let now = performance.now();

    if (now - startedAt >= limit) {
      callback(args);

      startedAt = now;
    }
  };
}
