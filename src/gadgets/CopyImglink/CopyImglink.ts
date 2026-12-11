import { log } from '@/shared/notifications';
import { domURL } from './modules/dom';
import { sourceURL } from './modules/source';

(() => {
    const { wgIsArticle, wgRevisionId, wgArticleId } = mw.config.get();

    if ((wgRevisionId === 0 && wgArticleId === 0) || !wgIsArticle) {
        return;
    }

    const copyImglink = async () => {
        try {
            const dom = domURL();
            const source = await sourceURL();

            const links = [...new Set([...dom, ...source])];

            const num = links.length;

            if (!num) {
                mw.notify('未找到外链图片。');
                return;
            }

            await navigator.clipboard.writeText(links.join('\n'));
            mw.notify(`已复制 ${num} 个外链图片到剪贴板。`, { type: 'success' });
        } catch (err) {
            log.error('CopyImglink', err);
        }
    };

    mw.util
        .addPortletLink('p-cactions', '#', '复制图片外链', 'CopyImglink', '复制图片外链')
        ?.addEventListener('click', (e) => {
            e.preventDefault();
            void copyImglink();
        });
})();
