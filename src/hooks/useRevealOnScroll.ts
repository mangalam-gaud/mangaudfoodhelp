import { useEffect } from 'react';

export function useRevealOnScroll(triggerKey?: string | number) {
  useEffect(() => {
    const reduced =
      typeof IntersectionObserver === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const io = reduced
      ? null
      : new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (entry.isIntersecting) {
                entry.target.classList.add('is-revealed');
                io?.unobserve(entry.target);
              }
            }
          },
          { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
        );

    const scanAndObserve = () => {
      const elements = Array.from(
        document.querySelectorAll<HTMLElement>('.reveal-on-scroll:not(.is-revealed)')
      );
      if (reduced) {
        elements.forEach((el) => el.classList.add('is-revealed'));
        return;
      }
      elements.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight * 0.96) {
          el.classList.add('is-revealed');
        } else {
          io?.observe(el);
        }
      });
    };

    scanAndObserve();

    const mo =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => scanAndObserve())
        : null;
    mo?.observe(document.body, { childList: true, subtree: true });

    return () => {
      io?.disconnect();
      mo?.disconnect();
    };
  }, [triggerKey]);
}

