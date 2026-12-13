declare global {
    interface Window {
        omnilabLabStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
    }
}

export function readStorageValue(key: string): string | null {
    try {
        return window.omnilabLabStorage.getItem(key);
    } catch {
        return null;
    }
}

export function writeStorageValue(key: string, value: string): void {
    try {
        window.omnilabLabStorage.setItem(key, value);
    } catch {
        // Persistence is optional. Keep the in-memory lab session usable.
    }
}

export function removeStorageValue(key: string): void {
    try {
        window.omnilabLabStorage.removeItem(key);
    } catch {
        // Persistence is optional. Keep the in-memory lab session usable.
    }
}
