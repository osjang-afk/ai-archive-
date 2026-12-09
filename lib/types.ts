export type Item = {
  id: string;
  title: string;
  team: string;
  category: string;
  url: string | null;
  description: string | null;
  tags: string[];
  file_path: string | null;
  file_name: string | null;
  author_id: string | null;
  author_name: string | null;
  author_email: string | null;
  created_at: string;
};
export type Category = { name: string; sort: number };
