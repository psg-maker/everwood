// 마을 저장본 읽고 쓰기. 못 읽는 저장본은 지우지 않고 따로 보관한다 (0.2.0: 업데이트로 형식이 바뀌어도 마을을 잃지 않게)
export const SAVE_KEY = "everwood.save";
export const BACKUP_KEY = "everwood.save.backup";
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function loadSave(store: Store, load: (data: any) => void): "none" | "ok" | "broken" {
  const raw = store.getItem(SAVE_KEY);
  if (!raw) return "none";
  try {
    load(JSON.parse(raw));
    return "ok";
  } catch (e) {
    console.warn("저장된 마을을 못 불러와 보관하고 새로 시작한다", e);
    store.setItem(BACKUP_KEY, raw);
    store.removeItem(SAVE_KEY);
    return "broken";
  }
}

/** 저장했으면 true */
export function writeSave(store: Store, data: unknown): boolean {
  try {
    store.setItem(SAVE_KEY, JSON.stringify(data));
    return true;
  } catch (e) {
    console.warn("마을 저장 실패", e);
    return false;
  }
}
