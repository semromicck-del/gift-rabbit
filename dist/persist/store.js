/**
 * Файловое хранилище состояния.
 * Пишем атомарно (tmp + rename), чтобы при падении не остался битый JSON.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { GameService } from "../telegram/service.js";
export class FileStore {
    file;
    constructor(file) {
        this.file = file;
    }
    load() {
        try {
            if (!existsSync(this.file))
                return null;
            const raw = readFileSync(this.file, "utf8");
            if (!raw.trim())
                return null;
            const snapshot = JSON.parse(raw);
            if (!snapshot || snapshot.version !== 1)
                return null;
            return GameService.fromSnapshot(snapshot);
        }
        catch (error) {
            console.error("Не удалось прочитать состояние:", error instanceof Error ? error.message : error);
            return null;
        }
    }
    save(service) {
        try {
            mkdirSync(dirname(this.file), { recursive: true });
            const tmp = `${this.file}.tmp`;
            writeFileSync(tmp, JSON.stringify(service.toSnapshot()), "utf8");
            renameSync(tmp, this.file);
        }
        catch (error) {
            console.error("Не удалось сохранить состояние:", error instanceof Error ? error.message : error);
        }
    }
}
