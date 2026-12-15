import { h, render } from 'preact';
import { StatsDialog } from './components/stats-dialog';
import './style.scss';

(() => {
    const { wgUserName, wgRelevantUserName } = mw.config.get(['wgUserName', 'wgRelevantUserName']);

    if (!wgUserName) {
        return;
    }

    let container: HTMLDivElement | null = null;
    let openSignal = 0;

    const openStatsDialog = (): void => {
        if (!container) {
            container = document.createElement('div');
            container.className = 'des-root';
            document.body.append(container);
        }
        openSignal += 1;
        render(
            h(StatsDialog, {
                currentUser: wgUserName,
                relevantUser: wgRelevantUserName ?? null,
                openSignal,
            }),
            container,
        );
    };

    const mountPortlet = (): void => {
        if (document.querySelector('#pt-daily-edit-stats')) {
            return;
        }

        const link =
            mw.util.addPortletLink(
                'p-personal',
                '#',
                '编辑统计',
                'pt-daily-edit-stats',
                '查看个人每日编辑数与增长统计',
                undefined,
                '#pt-mycontris',
            ) ??
            mw.util.addPortletLink(
                'p-tb',
                '#',
                '编辑统计',
                'pt-daily-edit-stats',
                '查看个人每日编辑数与增长统计',
            );

        if (!link) {
            return;
        }
        const skin = mw.config.get('skin');
        const anchor = link.querySelector('a');
        if (anchor && (skin === 'citizen' || skin === 'vector-2022' || skin === 'moeskin')) {
            // Vector 2022 的 addPortletLink 会自动插入图标占位，复用它以免重复留白。
            let icon = anchor.querySelector('.vector-icon, .citizen-ui-icon');
            if (!icon) {
                icon = document.createElement('span');
                if (skin !== 'moeskin') {
                    icon.className = skin === 'citizen' ? 'citizen-ui-icon' : 'vector-icon';
                }
                anchor.prepend(icon);
            }
            icon.classList.add('des-menu-icon');
            icon.setAttribute('aria-hidden', 'true');
        }

        link.addEventListener('click', event => {
            event.preventDefault();
            openStatsDialog();
        });
    };

    void mw.loader.using(['mediawiki.util', 'mediawiki.api'], () => {
        $(mountPortlet);
    });
})();
