import type { ApiEditResponse } from 'types-mediawiki-response';
import { api } from '@/shared/api';
import { log } from '@/shared/notifications';

(() => {
    const {
        wgNamespaceNumber,
        wgRevisionId,
        wgArticleId,
        wgIsArticle,
        wgUserName,
        wgRelevantUserName,
        wgPageName,
    } = mw.config.get();

    if (
        wgNamespaceNumber !== 2 ||
        (wgRevisionId === 0 && wgArticleId === 0) ||
        !wgIsArticle ||
        wgUserName !== wgRelevantUserName
    ) {
        return;
    }

    const clearUserpage = async () => {
        await api
            .postWithToken<ApiEditResponse>('csrf', {
                action: 'edit',
                title: wgPageName,
                text: '',
                summary: '清空页面',
                tags: 'Automation tool',
            })
            .then(() => {
                log.info('清理');
            })
            .catch(error => {
                log.error('CleanUserpage', error);
            });
    };

    mw.util
        .addPortletLink('p-cactions', '#', '清空页面', 'clear-userpage', '清空页面', 'r')
        ?.addEventListener('click', e => {
            e.preventDefault();
            void clearUserpage();
        });
})();
