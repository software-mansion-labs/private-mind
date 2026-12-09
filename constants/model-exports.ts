export const EXPORT_TAGS_THE_RUNNER_CANNOT_LOAD = [
  '/resolve/v0.8.0/',
  '/resolve/v0.9.0/',
  '/resolve/v0.10.0/',
  '/resolve/v0.11.0/',
];

export const EXPORT_FILES_THE_RUNNER_CANNOT_LOAD = [
  'gemma-4-E2B-it-ExecuTorch/resolve/v1.0.0/e2b/vulkan/gemma_4_e2b_vulkan_8da4w.pte',
  'gemma-4-E2B-it-ExecuTorch/resolve/v1.0.0/e2b/mlx/gemma_4_e2b_mlx_int4.pte',
  'LFM3-ExecuTorch/resolve/v1.0.0/1_7b/xnnpack/lfm_3_1_7b_xnnpack_8da4w.pte',
  'LFM3-ExecuTorch/resolve/v1.0.0/vl_2b/xnnpack/lfm_3_vl_2b_xnnpack_8da4w.pte',
];

export const runnerCanLoad = (source: string): boolean =>
  !EXPORT_TAGS_THE_RUNNER_CANNOT_LOAD.some((tag) => source.includes(tag)) &&
  !EXPORT_FILES_THE_RUNNER_CANNOT_LOAD.some((file) => source.endsWith(file));
