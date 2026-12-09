export type Item = {
  id: string;
  title: string;
  team: string;
  url: string | null;
  description: string | null;
  tags: string[];
  tools: string[];
  file_path: string | null;
  file_name: string | null;
  thumb_path: string | null;
  author_id: string | null;
  author_name: string | null;
  author_email: string | null;
  created_at: string;
};
