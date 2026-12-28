export interface Light { draw(o: object): void; clear(): void }
export declare function lightOver(): Light | null;
