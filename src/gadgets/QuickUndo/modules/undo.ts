import type { ApiEditResponse, ApiError } from 'types-mediawiki-response';
import { api } from '@/shared/api';
import { log } from '@/shared/notifications';

/**
 * 编辑响应与根级错误信封的交集。
 *
 * mw.Api 会把根级错误直接 reject，故下面读 data.error 的支路实际不可达，
 * 保留它只是为了不改变既有行为。
 */
type UndoResponse = ApiEditResponse & { error?: ApiError };

const undo = async (
    pageid: number,
    undoid: number,
    undoafter: number,
    ignoreabusefilter: boolean = true,
): Promise<void> => {
    await api
        .postWithToken<UndoResponse>('csrf', {
            action: 'edit',
            pageid,
            undo: undoid,
            undoafter,
            summary: '// QuickUndo',
            tags: 'Automation tool',
        })
        .then((data) => {
            if (data.edit && data.edit.result === 'Success') {
                if (data.edit.nochange !== undefined) {
                    mw.notify('这次编辑似乎已被撤销。');
                } else {
                    log.info('撤销');
                }
            } else if (
                data.edit &&
                data.edit.result === 'Failure' &&
                data.edit.abusefilter &&
                data.edit.abusefilter.actions.indexOf('warn') !== -1 &&
                ignoreabusefilter
            ) {
                mw.notify(`遇到${data.edit.abusefilter.id}号过滤器：${data.edit.abusefilter.description}，警告已忽略`);
                setTimeout(() => {
                    void undo(pageid, undoid, undoafter, false);
                }, 0);
            } else if (data.edit && data.edit.result === 'Failure') {
                if (data.error?.info === 'The edit could not be undone due to conflicting intermediate edits.') {
                    mw.notify('因存在冲突的中间编辑，本编辑不能撤销。', { type: 'error' });
                } else {
                    mw.notify('撤销失败: ' + (data.edit.info || JSON.stringify(data)), {
                        type: 'error',
                    });
                }
            }
        })
        .catch((err) => {
            log.error('QuickUndo', err);
        });
};

export { undo };
