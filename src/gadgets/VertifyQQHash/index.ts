import type { ApiQueryResponse, QueryPage } from 'types-mediawiki-response';
import { api } from '@/shared/api';

$(() => {
    const { wgNamespaceNumber, wgIsArticle } = mw.config.get();
    if (wgNamespaceNumber !== 2 || !wgIsArticle) {
        return;
    }

    const loadingPromise = mw.loader.using([
        'oojs-ui',
        'mediawiki.api',
        'mediawiki.util',
        'ext.gadget.libHashwasm',
        'ext.gadget.libOOUIDialog',
    ]);

    /**
     * 通过用户昵称查询用户名
     * @param displayname 用户昵称（显示名）
     * @returns 对应的用户名
     */
    const getUsernameByDisplayName = async (displayname: string): Promise<string> => {
        // 1. 用昵称查 userid
        const dnResult = await api.post<MoegirlDisplayNameResponse>({
            action: 'moedisplayname',
            format: 'json',
            op: 'get',
            displayname,
        });
        const entry = dnResult.displaynames?.[0];
        if (!entry) {
            throw new Error(`未找到昵称为"${displayname}"的用户。`);
        }
        const { userid } = entry;

        // 2. 用 userid 查实际用户名
        const userResult = await api.post<ApiQueryResponse>({
            action: 'query',
            list: 'users',
            ususerids: userid,
        });
        const username = userResult.query.users?.[0]?.name;
        if (!username) {
            throw new Error(`无法通过用户ID ${userid} 获取用户名。`);
        }
        return username;
    };

    /**
     * 通过用户名获取 QQHash
     * @param username 用户名
     * @returns QQHash；页面不存在或格式不正确时为 null
     */
    const getQQHash = async (username: string): Promise<string | null> => {
        const res = await api.post<ApiQueryResponse>({
            action: 'query',
            titles: `User:${username}/QQHash`,
            prop: 'revisions',
            rvprop: 'content',
        });
        const pages = (res.query.pages ?? []) as QueryPage<'revisions'>[];
        const content = pages[0]?.revisions?.[0]?.content ?? '';
        const match = content.match(/\{\{QQHash\s*\|\s*([\da-f]{128})\s*\}\}/i);
        return match?.[1] ?? null;
    };

    /**
     * 构建输入面板
     * @returns 面板容器与三个输入框
     */
    const createPanel = () => {
        const makeLabel = (text: string) => $('<div>').css({ fontWeight: 'bold', margin: '.6em 0 .2em' }).text(text);
        const makeInput = (id: string, placeholder: string) =>
            $('<input>').attr({ type: 'text', id, placeholder }).css({
                width: '100%',
                boxSizing: 'border-box',
                padding: '0.4em 0.5em',
                fontSize: '1em',
                border: '1px solid #a2a9b1',
                borderRadius: '2px',
                marginBottom: '0.2em',
            });
        const makeHint = (text: string) =>
            $('<div>').css({ fontSize: '0.85em', color: '#54595d', margin: '0.1em 0 0.3em' }).text(text);

        const $usernameInput = makeInput('qqhash-username', '留空则使用昵称查询');
        const $displaynameInput = makeInput('qqhash-displayname', '留空则使用用户名查询');
        const $qqInput = makeInput('qqhash-qq', '请输入QQ号码');

        const $panel = $('<div>')
            .css({ padding: '0.2em 0' })
            .append(
                makeLabel('用户名'),
                makeHint('与下方昵称二选一，优先使用用户名'),
                $usernameInput,
                makeLabel('用户昵称（显示名）'),
                makeHint('填写萌娘百科的显示名称，用户名留空时生效'),
                $displaynameInput,
                makeLabel('QQ号码'),
                $qqInput,
            );

        return { $panel, $usernameInput, $displaynameInput, $qqInput };
    };

    const openDialog = async () => {
        await loadingPromise;

        const { $panel, $usernameInput, $displaynameInput, $qqInput } = createPanel();

        const confirmed = await oouiDialog.confirm($panel, {
            title: 'QQ号码哈希验证',
            size: 'medium',
        });

        if (!confirmed) {
            return;
        }

        const usernameRaw = String($usernameInput.val() ?? '').trim();
        const displaynameRaw = String($displaynameInput.val() ?? '').trim();
        const qq = String($qqInput.val() ?? '').trim();

        if (!usernameRaw && !displaynameRaw) {
            await oouiDialog.alert('请输入用户名或用户昵称！', {
                title: '输入有误',
                size: 'medium',
            });
            return;
        }
        if (!/^[1-9]\d{4,9}$/.test(qq)) {
            await oouiDialog.alert('请输入合法的QQ号码（5~10位数字）！', {
                title: '输入有误',
                size: 'medium',
            });
            return;
        }

        try {
            // 解析最终用户名
            let username = usernameRaw;
            if (!username) {
                // 通过昵称查询
                username = await getUsernameByDisplayName(displaynameRaw);
            }

            const qqHash = await getQQHash(username);
            if (!qqHash) {
                await oouiDialog.alert(`未找到用户 ${oouiDialog.sanitize(username)} 的QQHash页面，或内容格式不正确。`, {
                    title: '未找到记录',
                    size: 'medium',
                });
                return;
            }

            const computed = await hashwasm.sha3(`MoegirlPediaUserQQHash-${username}-${qq}`, 512);
            const isMatch = computed === qqHash.toLowerCase();

            await oouiDialog.alert(
                `您输入的QQ号码与用户 ${oouiDialog.sanitize(username)} 的哈希记录<strong>${isMatch ? '相符' : '不符'}</strong>！`,
                {
                    title: isMatch ? '✅ 验证通过' : '❌ 验证失败',
                    size: 'medium',
                },
            );
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            await oouiDialog.alert(`验证失败：${oouiDialog.sanitize(message)}`, {
                title: '出错了',
                size: 'medium',
            });
        }
    };

    const portletLink = mw.util.addPortletLink('p-cactions', '#', 'QQ验证', 'ca-qqhash-verify', '验证用户的QQ号码哈希');
    if (portletLink) {
        const anchor = portletLink.querySelector('a');
        if (anchor) {
            anchor.addEventListener('click', (e) => {
                e.preventDefault();
                void openDialog();
            });
        }
    }
});
