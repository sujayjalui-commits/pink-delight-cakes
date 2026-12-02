(() => {
    const timeline = document.querySelector(".how-process-timeline");
    const chapters = timeline.querySelectorAll(".process-chapter");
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
        for (const chapter of chapters) {
            let fill = 0;
            if (glow) {
                const rect = chapter.getBoundingClientRect();
                const offset = Math.abs(pointer.y - rect.top - rect.height / 2);
                fill = glow * Math.max(0, 1 - offset / 90);
            }
            chapter.style.setProperty("--circle-fill", (fill * 100) + "%");
        }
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
