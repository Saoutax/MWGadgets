import type { ApiEditResponse } from 'types-mediawiki-response';
import { api } from '@/shared/api';
import { log } from '@/shared/notifications';

const { wgPageName } = mw.config.get();

const create = async (template: string, content: string = '') => {
    const text = content ? `{{${template}|${content}}}` : `{{${template}}}`;
    try {
        await api.postWithToken<ApiEditResponse>('csrf', {
            action: 'edit',
            text,
            title: wgPageName,
            summary: '快速创建分类页',
            tags: 'Automation tool',
        });
        log.info('创建');
    } catch (error) {
        log.error('QuickNewCat', error);
    }
};

const work = async (): Promise<void> => {
    await create('作品');
};

const character = async (): Promise<void> => {
    await create('作品中角色');
};

const music = async (): Promise<void> => {
    await create('作品中音乐');
};

const vup = async (): Promise<void> => {
    await create('虚拟角色/虚拟UP主');
};

const charainwork = async (content: string): Promise<void> => {
    await create('虚拟角色/作', content);
};

const real = async (content: string): Promise<void> => {
    await create('现实人物', content);
};

const author = async (content: string): Promise<void> => {
    await create('作者分类', content);
};

export { work, character, music, vup, charainwork, real, author };
