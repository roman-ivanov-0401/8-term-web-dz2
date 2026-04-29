import './style.css'
import initWasm, {
  merge_sort_repeated as mergeSortWasmRepeated,
  wasm_memory_bytes as wasmMemoryBytes
} from './wasm/rust_merge_sort.js'

const app = document.querySelector('#app')

app.innerHTML = `
  <main class="container">
    <h1>Сравнение merge sort: JavaScript vs Rust (WASM)</h1>
    <p class="description">
      Бенчмарк сравнивает время выполнения и оценку расхода памяти для одинаковых входных данных.
    </p>
    <div class="controls">
      <label>
        Размер массива:
        <input id="size" type="number" min="1000" step="1000" value="100000" />
      </label>
      <label>
        Кол-во прогонов:
        <input id="runs" type="number" min="1" max="20" value="5" />
      </label>
      <button id="run" disabled>Запустить сравнение</button>
    </div>
    <p id="status" class="status status-loading">Инициализация WebAssembly...</p>
    <pre id="result">Инициализация WebAssembly...</pre>
  </main>
`

function mergeSortJs(arr) {
  const data = new Uint32Array(arr)
  const buffer = new Uint32Array(data.length)
  mergeSortRange(data, buffer, 0, data.length)
  return data
}

function mergeSortRange(data, buffer, left, right) {
  if (right - left <= 1) return

  const mid = Math.floor((left + right) / 2)
  mergeSortRange(data, buffer, left, mid)
  mergeSortRange(data, buffer, mid, right)

  let i = left
  let j = mid
  let k = left

  while (i < mid && j < right) {
    if (data[i] <= data[j]) {
      buffer[k++] = data[i++]
    } else {
      buffer[k++] = data[j++]
    }
  }

  while (i < mid) buffer[k++] = data[i++]
  while (j < right) buffer[k++] = data[j++]

  for (let idx = left; idx < right; idx += 1) {
    data[idx] = buffer[idx]
  }
}

function getJsHeapBytesSync() {
  if ('memory' in performance && performance.memory?.usedJSHeapSize) {
    return performance.memory.usedJSHeapSize
  }
  return null
}

async function getJsHeapBytes() {
  const syncValue = getJsHeapBytesSync()
  if (syncValue !== null) {
    return syncValue
  }

  if ('measureUserAgentSpecificMemory' in performance) {
    try {
      const result = await performance.measureUserAgentSpecificMemory()
      return result.bytes
    } catch {
      return null
    }
  }

  return null
}

function estimateJsMemoryDeltaBytes(length) {
  // Fallback when browser memory APIs are unavailable: input copy + merge buffer.
  return length * Uint32Array.BYTES_PER_ELEMENT * 2
}

function toMb(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2)
}

function average(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

async function runJsBenchmark(baseData, runs) {
  const timings = []
  const memoryDeltas = []
  const estimatedDelta = estimateJsMemoryDeltaBytes(baseData.length)

  for (let i = 0; i < runs; i += 1) {
    const sample = new Uint32Array(baseData)
    const beforeHeap = await getJsHeapBytes()
    const start = performance.now()
    const sorted = mergeSortJs(sample)
    const elapsed = performance.now() - start
    const afterHeap = await getJsHeapBytes()

    timings.push(elapsed)
    if (beforeHeap !== null && afterHeap !== null) {
      memoryDeltas.push(afterHeap - beforeHeap)
    } else {
      memoryDeltas.push(estimatedDelta)
    }

    if (i === 0) {
      validateSorted(sorted)
    }
  }

  return {
    avgTimeMs: average(timings),
    avgJsHeapDeltaBytes: memoryDeltas.length > 0 ? average(memoryDeltas) : null
  }
}

async function runWasmBenchmark(baseData, runs) {
  const estimatedJsDelta = estimateJsMemoryDeltaBytes(baseData.length)
  const sample = new Uint32Array(baseData)
  const beforeHeap = await getJsHeapBytes()
  const beforeWasmBytes = wasmMemoryBytes()
  const start = performance.now()
  const sorted = mergeSortWasmRepeated(sample, runs)
  const elapsedTotal = performance.now() - start
  const afterHeap = await getJsHeapBytes()
  const afterWasmBytes = wasmMemoryBytes()

  validateSorted(sorted)

  return {
    avgTimeMs: elapsedTotal / runs,
    avgJsHeapDeltaBytes:
      beforeHeap !== null && afterHeap !== null
        ? (afterHeap - beforeHeap) / runs
        : estimatedJsDelta,
    avgWasmMemDeltaBytes: (afterWasmBytes - beforeWasmBytes) / runs
  }
}

function validateSorted(arrLike) {
  for (let i = 1; i < arrLike.length; i += 1) {
    if (arrLike[i - 1] > arrLike[i]) {
      throw new Error('Ошибка в сортировке: массив не отсортирован')
    }
  }
}

function formatBytes(value) {
  if (value === null) return 'n/a'
  return `${toMb(value)} MB`
}

function nextFrame() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve())
  })
}

function setStatus(text, variant = 'idle') {
  const statusEl = document.querySelector('#status')
  statusEl.textContent = text
  statusEl.className = `status status-${variant}`
}

function renderResult({ size, runs, jsResult, wasmResult }) {
  const timeWinner =
    jsResult.avgTimeMs < wasmResult.avgTimeMs ? 'JavaScript' : 'Rust (WASM)'

  const lines = [
    `Размер массива: ${size.toLocaleString('ru-RU')}`,
    `Прогонов: ${runs}`,
    '',
    'JavaScript merge sort:',
    `  Среднее время: ${jsResult.avgTimeMs.toFixed(2)} ms`,
    `  Средний delta JS heap: ${formatBytes(jsResult.avgJsHeapDeltaBytes)}`,
    '',
    'Rust (WASM) merge sort:',
    `  Среднее время: ${wasmResult.avgTimeMs.toFixed(2)} ms`,
    `  Средний delta JS heap: ${formatBytes(wasmResult.avgJsHeapDeltaBytes)}`,
    `  Средний delta WASM memory: ${formatBytes(wasmResult.avgWasmMemDeltaBytes)}`,
    '',
    `Быстрее в среднем: ${timeWinner}`
  ]

  document.querySelector('#result').textContent = lines.join('\n')
}

async function main() {
  const runButton = document.querySelector('#run')
  const resultEl = document.querySelector('#result')
  let isRunning = false
  runButton.disabled = true
  setStatus('Инициализация WebAssembly...', 'loading')

  await initWasm()
  runButton.disabled = false
  setStatus('Готово к запуску', 'ready')
  resultEl.textContent = 'WebAssembly готов. Нажмите "Запустить сравнение".'

  runButton.addEventListener('click', async () => {
    if (isRunning) return

    const size = Number(document.querySelector('#size').value)
    const runs = Number(document.querySelector('#runs').value)

    if (!Number.isInteger(size) || size < 1000) {
      resultEl.textContent = 'Размер массива должен быть целым числом >= 1000.'
      return
    }
    if (!Number.isInteger(runs) || runs < 1) {
      resultEl.textContent = 'Количество прогонов должно быть целым числом >= 1.'
      return
    }

    resultEl.textContent = 'Выполняю бенчмарк...'
    isRunning = true
    runButton.disabled = true
    runButton.textContent = 'Выполняется...'
    setStatus('Выполняется бенчмарк, подождите...', 'loading')
    try {
      // Allow browser to repaint status/button state before heavy work starts.
      await nextFrame()

      const data = Array.from({ length: size }, () =>
        Math.floor(Math.random() * 1_000_000)
      )
      const typedData = Uint32Array.from(data)
      const warmupData = typedData.slice(0, Math.min(typedData.length, 4096))

      // Warm-up to reduce one-time JIT and initialization noise.
      mergeSortJs(warmupData)
      mergeSortWasmRepeated(warmupData, 1)

      const jsResult = await runJsBenchmark(typedData, runs)
      const wasmResult = await runWasmBenchmark(typedData, runs)
      renderResult({ size, runs, jsResult, wasmResult })
      setStatus('Бенчмарк завершен', 'ready')
    } catch (error) {
      resultEl.textContent = `Ошибка выполнения: ${error}`
      setStatus('Ошибка выполнения бенчмарка', 'error')
    } finally {
      isRunning = false
      runButton.disabled = false
      runButton.textContent = 'Запустить сравнение'
    }
  })
}

main().catch((error) => {
  document.querySelector('#result').textContent = `Ошибка инициализации WASM: ${error}`
  setStatus('Ошибка инициализации WebAssembly', 'error')
})
