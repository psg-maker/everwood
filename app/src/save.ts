// 마을 저장본 읽고 쓰기 (0.2.0). 원칙: 못 읽은 원본은 절대 지우거나 덮어쓰지 않는다.
// 업데이트로 형식이 바뀌어 불러오기에 실패해도, 고친 버전에서 되살릴 수 있어야 한다
export const SAVE_KEY = "everwood.save";
export const BACKUP_KEY = "everwood.save.backup"; // 뒤에 .시각이 붙는다. 여러 번 실패해도 서로 덮어쓰지 않는다
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * none: 저장본 없음 · ok: 불러옴 · broken: 못 읽어 보관본으로 옮김
 * locked: 원본을 안전하게 보관하지 못함(저장 공간 부족, 저장소를 읽을 수 없음 등). 원본이 SAVE_KEY에 그대로 있을 수 있으므로
 *         이번 실행에서는 저장·삭제를 모두 막는다
 */
export type SaveState = "none" | "ok" | "broken" | "locked";

export function openSaves(from: Store | (() => Store), load: (data: any) => void, now = Date.now()) {
  let store: Store | undefined, raw: string | null = null;
  let state: SaveState = "none";
  try {
    store = typeof from === "function" ? from() : from;
    raw = store.getItem(SAVE_KEY);
  } catch (e) {
    console.warn("저장소를 읽을 수 없다", e);
    state = "locked";
  }
  if (store && raw !== null) {
    try {
      load(JSON.parse(raw));
      state = "ok";
    } catch (e) {
      console.warn("저장된 마을을 못 불러와 보관하고 새로 시작한다", e);
      state = "locked";
      try {
        let key = `${BACKUP_KEY}.${now}`;
        for (let n = 1; store.getItem(key) !== null; n++) key = `${BACKUP_KEY}.${now}.${n}`; // 있는 보관본은 덮어쓰지 않는다
        store.setItem(key, raw);
        if (store.getItem(key) === raw) { // 보관본을 확인한 뒤에만 원래 자리를 비운다
          store.removeItem(SAVE_KEY);
          state = "broken";
        }
      } catch (e2) {
        console.warn("보관도 실패했다. 원본을 그대로 둔다", e2);
      }
    }
  }
  return {
    state,
    /** 저장했으면 true. 실패하면 직전 저장본이 그대로 남는다 */
    write(data: unknown): boolean {
      if (!store || state === "locked") return false;
      try {
        store.setItem(SAVE_KEY, JSON.stringify(data));
        return true;
      } catch (e) {
        console.warn("마을 저장 실패", e);
        return false;
      }
    },
    /** 사용자가 새 마을을 고르거나 저장하지 않고 종료를 골랐을 때만 부른다 */
    drop(): void {
      if (!store || state === "locked") return;
      try { store.removeItem(SAVE_KEY); } catch (e) { console.warn("저장본 삭제 실패", e); }
    },
  };
}
