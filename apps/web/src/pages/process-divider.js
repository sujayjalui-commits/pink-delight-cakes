(() => {
    const timeline = document.querySelector(".how-process-timeline");
    const enabled = matchMedia("(hover: hover) and (pointer: fine) and (min-width: 1025px) and (prefers-reduced-motion: no-preference)");
    let pointer;
    let frame;

    function update() {
        frame = 0;
        const bounds = timeline.getBoundingClientRect();
        let glow = 0;
        if (enabled.matches && pointer && pointer.y >= bounds.top && pointer.y <= bounds.bottom) {
            const distance = Math.abs(pointer.x - bounds.left - bounds.width / 2);
            glow = Math.max(0, 1 - distance / 72);
            if (glow) {
                const inset = parseFloat(getComputedStyle(timeline, "::after").top);
                timeline.style.setProperty("--pointer-y", (pointer.y - bounds.top - inset) + "px");
            }
        }
        timeline.style.setProperty("--line-glow", glow);
    }

    function schedule() {
        if (!frame) frame = requestAnimationFrame(update);
    }

    timeline.addEventListener("pointermove", event => {
        pointer = { x: event.clientX, y: event.clientY };
        schedule();
    });
    timeline.addEventListener("pointerleave", () => {
        pointer = null;
        schedule();
    });
    window.addEventListener("scroll", () => { if (pointer) schedule(); }, { passive: true });
    enabled.addEventListener("change", schedule);
})();
