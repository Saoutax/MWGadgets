import type { ApiEditResponse, ApiParseResponse } from 'types-mediawiki-response';
import { api } from '@/shared/api';
import { edit, editAll, link } from './icon';
import { msg } from './message';
import './style.scss';

const getLinkTitle = (element: Element): string =>
    decodeURI($(element).attr('href')!.slice(1)).replaceAll('%2F', '/');

const getWikitext = (title: string): Promise<string> =>
    new Promise(resolve => {
        api.get<ApiParseResponse>({
            action: 'parse',
            page: title,
            redirects: true,
            prop: 'wikitext',
        })
            .done(data => {
                // formatversion=2 下 parse.wikitext 就是纯字符串，不再多取一层 ['*']
                resolve(data.parse.wikitext ?? '');
            })
            .fail(error => {
                resolve(error);
            });
    });

const linksList = (): Record<string, number> => {
    const list = new Map<string, number>();

    document.querySelectorAll<HTMLLinkElement>('.mw-disambig').forEach(element => {
        const title = getLinkTitle(element);
        list.set(title, (list.get(title) ?? 0) + 1);
    });

    return Object.fromEntries(list);
};

$(() => {
    const { wgIsArticle, wgPageContentModel, wgPageName } = mw.config.get();

    if (!wgIsArticle || wgPageContentModel !== 'wikitext') {
        return;
    }

    $('.mw-disambig').each(function () {
        const title = getLinkTitle(this);
        const displayTitle = $(this).text();
        let titleId = title.split('.').join('');
        const repeat = $(`#${titleId}`).length;
        if (repeat > 0) {
            titleId = titleId + repeat + 1;
        }
        const edit_icon = linksList()[title] === 0 ? edit : editAll;
        const send = (text: string): void => {
            $(`#${titleId} ul`).empty().append(`<li>${text}</li>`);
        };

        const $element = $(this);

        $element.after(
            $('<div>', {
                id: titleId,
                class: 'disambig-box',
            })
                .on('mouseleave', () => {
                    $(`#${titleId}`).hide(150, 'swing');
                })
                .append('<ul class="disambig-ul">'),
            $('<sup>').append(
                $('<a>', {
                    href: 'javascript:void(0)',
                    text: '?',
                    class: titleId,
                }),
            ),
        );

        const showSenses = async () => {
            $(`#${titleId}`).css({
                left: $element.position().left + 10,
                top: $element.position().top + 16,
            });
            send(msg.loading);
            $(`#${titleId}`).show(150, 'swing');

            const senses = await getWikitext(title);
            const senseList = senses
                .split('\n')
                .map(sense => {
                    const separatorIndex = sense.indexOf('——');
                    return separatorIndex === -1 ? '' : sense.slice(0, separatorIndex);
                })
                .map(sense => {
                    if (/\[\[/g.test(sense) && !/\[\[File:/gi.test(sense)) {
                        return sense.split('[[')[1]?.split(']]')[0];
                    } else if (/\{\{(dis|dl)\|/gi.test(sense)) {
                        return sense.split(/\{\{(dis|dl)\|/gi)[2];
                    } else if (/\{\{coloredlink\|/gi.test(sense)) {
                        return sense.split(/\{\{coloredlink\|/gi)[2];
                    }
                    return undefined;
                })
                .filter((sense): sense is string => sense !== undefined && sense !== null)
                .map(sense => sense.split('|')[0]);

            $(`#${titleId} ul`).empty();
            if (!senseList[0]) {
                return send(msg.loadingFailed);
            }
            for (const sense of senseList) {
                if (!sense) {
                    return;
                }
                const safeSense = sense.replaceAll('"', '&quot;');
                $(`#${titleId} ul`).append(
                    `<li id="${safeSense}">${sense}<a href="/${safeSense}">${link}</a><a>${edit_icon}</a></li>`,
                );
                const replaceWithSense = async () => {
                    send(msg.editing);
                    const wikitext = await getWikitext(wgPageName);
                    let originLink = `[[${title}]]`;
                    if (title !== displayTitle) {
                        originLink = `[[${title}|${displayTitle}]]`;
                    }
                    api.postWithToken<ApiEditResponse>('csrf', {
                        action: 'edit',
                        text: wikitext.replaceAll(originLink, `[[${sense}|${displayTitle}]]`),
                        title: wgPageName,
                        minor: true,
                        nocreate: true,
                        summary: `${msg.disambig}：[[${title}]]→[[${sense}]]`,
                        tags: 'Automation tool',
                        errorformat: 'plaintext',
                    })
                        .done(() => {
                            send(msg.edited);
                            window.location.reload();
                        })
                        .fail(error => {
                            send(`${msg.editFailed}（${error}）`);
                        });
                };
                document.getElementById(sense)!.lastChild!.addEventListener('click', () => {
                    void replaceWithSense();
                });
            }
        };

        $(`a.${titleId}`).on('mouseenter', () => {
            void showSenses();
        });
    });
});
