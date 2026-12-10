export interface Paginated<T> {
    data: T[];
    from: number | null;
    to: number | null;
    total: number;
    last_page: number;
    current_page: number;
    links: { url: string | null; label: string; active: boolean }[];
}

export interface BoardBranch {
    id: number;
    name: string;
    code: string | null;
    pack_label: string;
}
