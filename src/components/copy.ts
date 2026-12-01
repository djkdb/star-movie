/**
 * Phrases that more than one surface says, kept in one place so they stay the
 * same sentence wherever they appear.
 */

/**
 * An empty review is a quiet night, not a missing field. This replaced
 * "작성된 감상평이 없습니다", which reported a gap in a record — the coldest
 * possible line to meet on the card that holds a memory.
 */
export const NO_REVIEW_TEXT = '그날은 따로 적어 두지 않았어요.';

/**
 * What the two delete confirmations say.
 *
 * They used to describe a data operation — "블랙홀 아카이브로 이동하고
 * 별자리 연결에서 제거합니다" — at the one moment the app asks you to let go
 * of a film you watched. Sending a disappointment into a black hole is the
 * most characterful thing this archive does; the dialog may as well say so,
 * and say plainly which of the two is the one you cannot undo.
 */
export const SOFT_DELETE_DESCRIPTION =
  '이 별을 블랙홀로 보냅니다. 이어 둔 별자리에서는 빠지지만, 보관함에서 언제든 다시 꺼낼 수 있어요.';
export const HARD_DELETE_DESCRIPTION =
  '이 별을 완전히 지웁니다. 블랙홀에도 남지 않고, 되돌릴 수 없어요.';
