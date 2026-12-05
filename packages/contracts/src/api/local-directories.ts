/** Read-only listing for the private browser folder picker and CLI. */
export interface LocalDirectoriesResponse {
  root: string;
  path: string;
  parent: string | null;
  directories: Array<{ name: string; path: string }>;
}
