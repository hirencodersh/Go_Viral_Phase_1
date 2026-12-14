import { useLayoutEffect } from "react";

type BodyStyles = Pick<
  CSSStyleDeclaration,
  "position" | "top" | "left" | "right" | "width" | "overflow" | "paddingRight"
>;

let lockCount = 0;
let savedPageState: { scrollX: number; scrollY: number; styles: BodyStyles } | null = null;

export function useBodyScrollLock() {
  useLayoutEffect(() => {
    const body = document.body;

    if (lockCount === 0) {
      const scrollX = window.scrollX;
      const scrollY = window.scrollY;
      savedPageState = {
        scrollX,
        scrollY,
        styles: {
          position: body.style.position,
          top: body.style.top,
          left: body.style.left,
          right: body.style.right,
          width: body.style.width,
          overflow: body.style.overflow,
          paddingRight: body.style.paddingRight,
        },
      };

      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
      body.style.position = "fixed";
      body.style.top = `${-scrollY}px`;
      body.style.left = `${-scrollX}px`;
      body.style.right = "0";
      body.style.width = "100%";
      body.style.overflow = "hidden";
      if (scrollbarWidth > 0) body.style.paddingRight = `${scrollbarWidth}px`;
    }

    lockCount += 1;
    return () => {
      lockCount = Math.max(0, lockCount - 1);
      if (lockCount !== 0 || !savedPageState) return;

      const { scrollX, scrollY, styles } = savedPageState;
      body.style.position = styles.position;
      body.style.top = styles.top;
      body.style.left = styles.left;
      body.style.right = styles.right;
      body.style.width = styles.width;
      body.style.overflow = styles.overflow;
      body.style.paddingRight = styles.paddingRight;
      savedPageState = null;
      window.scrollTo(scrollX, scrollY);
    };
  }, []);
}
