/**
 * Lightbox fit: the largest frame a sheet can take on this screen, upright or
 * lying, without passing under a control.
 *
 * Nothing is tied to a kind of device: the controls are measured where the
 * stylesheet has put them, every way of going round them is tried (above,
 * below, beside), and the widest result wins.
 */

// Clear space kept between the sheet and a control.
const CONTROL_GAP_PX = 8;

function overlaps(frame, box) {
    return frame.left < box.right + CONTROL_GAP_PX
        && frame.left + frame.width > box.left - CONTROL_GAP_PX
        && frame.top < box.bottom + CONTROL_GAP_PX
        && frame.top + frame.height > box.top - CONTROL_GAP_PX;
}

// The margins worth trying on each side: none, or just enough to clear one of the controls.
function possibleMargins(area, controls) {
    const top = [area.top];
    const bottom = [area.bottom];
    const side = [0];
    controls.forEach(box => {
        if (box.top + box.bottom < area.top + area.bottom) top.push(box.bottom + CONTROL_GAP_PX);
        else bottom.push(box.top - CONTROL_GAP_PX);
        if (box.left + box.right < area.left + area.right) side.push(box.right + CONTROL_GAP_PX - area.left);
        else side.push(area.right - box.left + CONTROL_GAP_PX);
    });
    return { top, bottom, side };
}

/**
 * @param {{left: number, top: number, right: number, bottom: number}} area the usable screen
 * @param {number} ratio width of the sheet divided by its height
 * @param {number} maxWidth width beyond which the sheet would look blurred
 * @param {Array<{left: number, top: number, right: number, bottom: number}>} controls
 * @returns {{left: number, top: number, width: number, height: number}}
 */
export function largestFrame(area, ratio, maxWidth, controls) {
    const margins = possibleMargins(area, controls);
    let best = null;
    margins.top.forEach(top => margins.bottom.forEach(bottom => margins.side.forEach(side => {
        const boxWidth = area.right - area.left - 2 * side;
        const boxHeight = bottom - top;
        if (boxWidth <= 0 || boxHeight <= 0) return;
        const width = Math.min(boxWidth, boxHeight * ratio, maxWidth);
        const height = width / ratio;
        const frame = {
            left: (area.left + area.right - width) / 2,
            top: top + (boxHeight - height) / 2,
            width,
            height,
        };
        if (best && width <= best.width) return;
        if (!controls.some(box => overlaps(frame, box))) best = frame;
    })));
    return best || { left: area.left, top: area.top, width: area.right - area.left, height: (area.right - area.left) / ratio };
}
