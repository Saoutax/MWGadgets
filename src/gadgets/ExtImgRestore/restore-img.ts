const sanitizeUrl = (value: string): string => {
    const trimmed = value.trim();
    if (!trimmed) {
        return '';
    }

    try {
        const parsed = new URL(trimmed, window.location.origin);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            return parsed.href;
        }
    } catch {
        return '';
    }

    return '';
};

const restoreImg = (
    $el: JQuery<HTMLElement>,
    src: string,
    style: string,
    isLink: boolean,
): void => {
    const safeSrc = sanitizeUrl(src);
    const img = new Image();
    img.addEventListener('load', () => {
        const $img = $(img);

        if (style) {
            $img.attr('style', style);
        }

        if (isLink) {
            const safeHref = safeSrc || '#';
            const link = $('<a>')
                .attr({
                    target: $el.attr('target') ?? '_blank',
                    rel: $el.attr('rel') ?? 'noopener noreferrer',
                    class: $el.attr('class') ?? '',
                    title: $el.attr('title') ?? '',
                })
                .append($img);
            const anchor = link[0];
            if (anchor instanceof HTMLAnchorElement) {
                anchor.href = safeHref;
            }
            $el.replaceWith(link);
        } else {
            $el.replaceWith($img);
        }
    });
    img.src = safeSrc;
    img.alt = safeSrc;
};

export { restoreImg };
