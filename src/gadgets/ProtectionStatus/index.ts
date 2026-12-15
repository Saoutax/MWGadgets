const protectText = (type: string[] | undefined) => {
    const protect = type?.[0] ?? '';
    switch (protect) {
        case 'sysop':
            return ' [Sysop]';
        case 'patrolleredit':
            return ' [Patroller]';
        case 'techedit':
            return ' [Techeditor]';
        case 'extendedconfirmed':
            return ' [Extendedconfirmed]';
        case 'autoconfirmed':
            return ' [Autoconfirmed]';
        default:
            return '';
    }
};

(() => {
    const {
        wgRestrictionEdit,
        wgRestrictionMove,
        wgRevisionId,
        wgArticleId,
        wgIsProbablyEditable,
    } = mw.config.get();

    if ((wgRevisionId === 0 && wgArticleId === 0) || !(wgRestrictionEdit && wgRestrictionMove)) {
        return;
    }

    if (wgRestrictionEdit) {
        const editButton = wgIsProbablyEditable
            ? document.querySelector('#ca-edit a')
            : document.querySelector('#ca-viewsource a');
        editButton?.insertAdjacentHTML('beforeend', protectText(wgRestrictionEdit));
    }

    if (wgRestrictionMove) {
        document
            .querySelector('#ca-move a')
            ?.insertAdjacentHTML('beforeend', protectText(wgRestrictionMove));
    }
})();
