use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn merge_sort(input: &[u32]) -> Vec<u32> {
    let mut data = input.to_vec();
    merge_sort_with_scratch(&mut data);
    data
}

#[wasm_bindgen]
pub fn merge_sort_repeated(input: &[u32], runs: u32) -> Vec<u32> {
    if runs == 0 {
        return input.to_vec();
    }

    let mut work = input.to_vec();
    let mut last = vec![0; input.len()];
    let mut scratch = vec![0; input.len()];

    for _ in 0..runs {
        work.copy_from_slice(input);
        let n = work.len();
        merge_sort_recursive(&mut work, &mut scratch, 0, n);
        last.copy_from_slice(&work);
    }

    last
}

fn merge_sort_with_scratch(data: &mut [u32]) {
    if data.len() <= 1 {
        return;
    }

    let n = data.len();
    let mut scratch = vec![0; n];
    merge_sort_recursive(data, &mut scratch, 0, n);
}

fn merge_sort_recursive(data: &mut [u32], scratch: &mut [u32], left: usize, right: usize) {
    if right - left <= 1 {
        return;
    }

    let mid = (left + right) / 2;
    merge_sort_recursive(data, scratch, left, mid);
    merge_sort_recursive(data, scratch, mid, right);

    let mut i = left;
    let mut j = mid;
    let mut k = left;

    while i < mid && j < right {
        if data[i] <= data[j] {
            scratch[k] = data[i];
            i += 1;
        } else {
            scratch[k] = data[j];
            j += 1;
        }
        k += 1;
    }

    while i < mid {
        scratch[k] = data[i];
        i += 1;
        k += 1;
    }

    while j < right {
        scratch[k] = data[j];
        j += 1;
        k += 1;
    }

    data[left..right].copy_from_slice(&scratch[left..right]);
}

#[wasm_bindgen]
pub fn wasm_memory_bytes() -> usize {
    #[cfg(target_arch = "wasm32")]
    {
        core::arch::wasm32::memory_size(0) * 65536
    }

    #[cfg(not(target_arch = "wasm32"))]
    {
        0
    }
}
