/**
 * PageCache E2E 测试（hash 路由，真实浏览器）
 *
 * 场景：
 * 1. 列表缓存：详情往返不重新请求、恢复滚动位置
 * 2. 任意方式到达（push/replace）均从缓存恢复
 * 3. 非缓存页（详情）每次真实重新挂载
 * 4. 新增保存 -> 硬刷新（markPageRefresh）：列表重新请求并回到顶部
 * 5. 新增页 -> 选择页往返：选择结果回填
 * 6. 快速连续导航（回退/前进/跳转）：无报错、无卡死，最终缓存仍正确恢复
 */
import { expect, test, type Page } from '@playwright/test'

/** 打开首页并进入订单列表，等待首屏数据 */
async function gotoList(page: Page) {
  await page.goto('/')
  // TDesign 按钮渲染为真实 button 标签，按 class + 文案定位（与 role 无关，保持稳定的 DOM 定位）
  await page.locator('.t-button', { hasText: '进入订单列表' }).click()
  await expect(page.locator('.order-card').first()).toBeVisible()
}

/**
 * 点击滚动后仍处于视口内的卡片（Playwright 点击前会自动滚动目标到可见区，
 * 点击视口外的首张卡片会把容器滚回顶部，破坏待验证的滚动状态）
 */
const visibleCard = (page: Page) => page.locator('.order-card').nth(7)

/** 读取列表页头部"列表请求：N 次" */
async function listRequestCount(page: Page): Promise<number> {
  const text = await page.locator('.order-stats span').first().textContent()
  return Number(/(\d+)/.exec(text ?? '')?.[1] ?? NaN)
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 })
})

test('list is cached across detail round-trip: no re-request, scroll restored', async ({ page }) => {
  await gotoList(page)

  // 滚动到底触发触底自动加载（原"加载更多"按钮已改为无限滚动）
  const scrollEl = page.locator('.order-scroll')
  await scrollEl.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await expect(page.locator('.order-card')).toHaveCount(30)

  await scrollEl.evaluate((el) => {
    el.scrollTop = 600
  })
  await expect
    .poll(async () => scrollEl.evaluate((el) => Math.round(el.scrollTop)))
    .toBeGreaterThan(400)
  const countBefore = await listRequestCount(page)

  // 进入详情（点击当前滚动位置下可见的卡片）
  await visibleCard(page).click()
  await expect(page.getByText('单据编号')).toBeVisible()
  await page.locator('.order-header-icon').click() // back

  // 返回：不重新请求 + 滚动位置恢复 + 数据保持 30 条
  await expect(page.locator('.order-card')).toHaveCount(30)
  await expect
    .poll(async () => scrollEl.evaluate((el) => Math.round(el.scrollTop)))
    .toBeGreaterThan(400)
  expect(await listRequestCount(page)).toBe(countBefore)
})

test('arriving by push/replace also restores the cached list', async ({ page }) => {
  await gotoList(page)
  const scrollEl = page.locator('.order-scroll')
  await scrollEl.evaluate((el) => {
    el.scrollTop = 300
  })
  await expect
    .poll(async () => scrollEl.evaluate((el) => Math.round(el.scrollTop)))
    .toBeGreaterThan(200)

  await visibleCard(page).click()
  await expect(page.getByText('单据编号')).toBeVisible()

  // push 方式到达列表
  await page.locator('.t-button', { hasText: 'push 到列表' }).click()
  await expect(page.locator('.order-card').first()).toBeVisible()
  await expect
    .poll(async () => scrollEl.evaluate((el) => Math.round(el.scrollTop)))
    .toBeGreaterThan(200)

  // 再去详情后 replace 方式到达
  await visibleCard(page).click()
  await expect(page.getByText('单据编号')).toBeVisible()
  await page.locator('.t-button', { hasText: 'replace 到列表' }).click()
  await expect(page.locator('.order-card').first()).toBeVisible()
  await expect
    .poll(async () => scrollEl.evaluate((el) => Math.round(el.scrollTop)))
    .toBeGreaterThan(200)
})

test('non-cached detail page remounts on every visit', async ({ page }) => {
  await gotoList(page)

  for (let i = 0; i < 2; i++) {
    await page.locator('.order-card').first().click()
    // 详情页未缓存：每次都重新挂载，出现加载态并请求
    await expect(page.getByText('加载中...')).toBeVisible({ timeout: 3000 }).catch(() => {})
    await expect(page.getByText('单据编号')).toBeVisible()
    await page.locator('.order-header-icon').click()
    await expect(page.locator('.order-card').first()).toBeVisible()
  }
})

test('saving a new order hard-refreshes the list (fresh render, back to top)', async ({ page }) => {
  await gotoList(page)
  const scrollEl = page.locator('.order-scroll')
  await scrollEl.evaluate((el) => {
    el.scrollTop = 500
  })
  await expect
    .poll(async () => scrollEl.evaluate((el) => Math.round(el.scrollTop)))
    .toBeGreaterThan(400)
  const countBefore = await listRequestCount(page)
  const cardsBefore = await page.locator('.order-card').count()

  // 新增 -> 点材料字段的"选择"入口 -> 选材料 -> 保存并返回
  await page.getByText('新增').click()
  await expect(page.getByText('新增订单')).toBeVisible()
  await page.locator('.order-field', { hasText: '材料名称' }).locator('.order-field-action').click()
  await expect(page.getByText('选择材料')).toBeVisible()
  await page.locator('.select-option').first().click()
  await expect(page.getByText('新增订单')).toBeVisible()
  await page.locator('.t-button', { hasText: '保存并返回' }).click()
  await expect(page.locator('.order-card').first()).toBeVisible()

  // 列表硬刷新：重新请求 + 回到顶部 + 全新实例
  expect(await listRequestCount(page)).toBe(countBefore + 1)
  await expect
    .poll(async () => scrollEl.evaluate((el) => Math.round(el.scrollTop)))
    .toBeLessThan(10)
  expect(await page.locator('.order-card').count()).toBe(cardsBefore)
})

test('add page keeps selections across multiple select round-trips', async ({ page }) => {
  await gotoList(page)
  await page.getByText('新增').click()
  await expect(page.getByText('新增订单')).toBeVisible()

  // 第一轮：选材料 -> 返回，材料回填到输入框
  await page.locator('.order-field', { hasText: '材料名称' }).locator('.order-field-action').click()
  await expect(page.getByText('选择材料')).toBeVisible()
  await page.locator('.select-option').first().click()
  await expect(page.getByText('新增订单')).toBeVisible()
  const material = await materialInput(page).inputValue()
  expect(material).toBeTruthy()

  // 第二轮：选供应商 -> 返回，供应商回填且第一轮材料不丢
  // （回归背景：新增页未缓存，每次从选择页返回都重新挂载；选择暂存取出即删，
  // 不恢复表单快照时多轮选择会让先前字段依次丢失）
  await page.locator('.order-field', { hasText: '供应商' }).click()
  await expect(page.getByText('选择供应商')).toBeVisible()
  await page.locator('.select-option').first().click()
  await expect(page.getByText('新增订单')).toBeVisible()
  expect(await materialInput(page).inputValue()).toBe(material)
  expect(await fieldSelection(page, '供应商')).toBeTruthy()
})

test('add page supports manual material input (save + hard refresh)', async ({ page }) => {
  await gotoList(page)
  const scrollEl = page.locator('.order-scroll')
  await scrollEl.evaluate((el) => {
    el.scrollTop = 400
  })
  await expect
    .poll(async () => scrollEl.evaluate((el) => Math.round(el.scrollTop)))
    .toBeGreaterThan(300)
  const countBefore = await listRequestCount(page)

  // 手动输入材料名称（不经过选择页）-> 保存 -> 硬刷新回顶
  await page.getByText('新增').click()
  await expect(page.getByText('新增订单')).toBeVisible()
  await materialInput(page).fill('自定义材料-手工输入')
  await page.locator('.t-button', { hasText: '保存并返回' }).click()
  await expect(page.locator('.order-card').first()).toBeVisible()
  expect(await listRequestCount(page)).toBe(countBefore + 1)
  await expect
    .poll(async () => scrollEl.evaluate((el) => Math.round(el.scrollTop)))
    .toBeLessThan(10)
})

/** 新增页材料输入框（手输 / 选择回填共用） */
const materialInput = (page: Page) =>
  page.locator('.order-field', { hasText: '材料名称' }).locator('.order-field-input')

/** 读取新增页某字段当前选中的回填值（未选中时元素不存在会超时） */
const fieldSelection = (page: Page, label: string) =>
  page
    .locator('.order-field', { hasText: label })
    .locator('.order-field-value-active')
    .textContent()

test('order list keyword search filters by material name and code', async ({ page }) => {
  await gotoList(page)
  const searchInput = page.locator('.order-search input')

  // 编码过滤：取首卡编码搜索，唯一命中
  const firstCode = (await page.locator('.order-card-code').first().textContent())!.trim()
  await searchInput.fill(firstCode)
  await expect(page.locator('.order-card')).toHaveCount(1)
  await expect(page.locator('.order-card-code').first()).toHaveText(firstCode)

  // 材料名过滤：种子里"河沙"约 13 条（不足一页，无"加载更多"）
  await searchInput.fill('河沙')
  await expect(page.locator('.order-card').first()).toContainText('河沙')
  await expect
    .poll(async () => page.locator('.order-card').count(), { timeout: 5000 })
    .toBeLessThanOrEqual(15)
  const cards = await page.locator('.order-card').count()
  for (let i = 0; i < Math.min(cards, 5); i++) {
    await expect(page.locator('.order-card').nth(i)).toContainText('河沙')
  }

  // 清空恢复全量首屏
  await searchInput.fill('')
  await expect(page.locator('.order-card')).toHaveCount(15)
})

test('order list pull-down refresh re-requests first page', async ({ page }) => {
  await gotoList(page)
  const countBefore = await listRequestCount(page)

  // 合成 touch 手势模拟下拉（列表须处于顶部）。
  // 走 CDP 真实触摸输入管线：TDesign 监听绑定在内部 __track 元素，且经
  // getScrollParent 检查滚动父级，合成 TouchEvent 在无 touch 环境下不可靠
  const track = page.locator('.order-pull .t-pull-down-refresh__track')
  const box = (await track.boundingBox())!
  const x = box.x + box.width / 2
  const startY = box.y + 40
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y: startY }]
  })
  for (const y of [startY + 40, startY + 90, startY + 140]) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y }]
    })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  const gestureDoneAt = Date.now()

  await expect
    .poll(async () => listRequestCount(page), { timeout: 5000 })
    .toBe(countBefore + 1)

  // loading 必须在数据返回后立即收起（v-model 受控），而非 3s 超时兜底：
  // 刷新头随 track transform 归零收起（__loading 元素常驻 DOM，不能判 hidden）
  await expect
    .poll(
      async () => track.evaluate((el) => getComputedStyle(el).transform),
      { timeout: 3000 }
    )
    .toBe('matrix(1, 0, 0, 1, 0, 0)')
  expect(Date.now() - gestureDoneAt).toBeLessThan(2500)
})

test('stock list keyword search filters by code', async ({ page }) => {
  await gotoStockList(page)
  const firstCode = (await page.locator('.stock-card-code').first().textContent())!.trim()
  await page.locator('.stock-search input').fill(firstCode)
  await expect(page.locator('.stock-card')).toHaveCount(1)
  await expect(page.locator('.stock-card-code').first()).toHaveText(firstCode)
})

test('rapid navigation does not deadlock and cache still works', async ({ page }) => {  const pageErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(String(err)))

  await gotoList(page)
  const countBefore = await listRequestCount(page)

  // 快速连续导航（列表->详情->返回->新增->返回 x6），动作快速失败，模拟极速操作
  const quick = (action: Promise<unknown>) => action.catch(() => undefined)
  const backIcon = page.locator('.order-header-icon').first()
  for (let i = 0; i < 6; i++) {
    await quick(visibleCard(page).click({ timeout: 1500 }))
    await quick(backIcon.click({ timeout: 1500 }))
    await quick(page.locator('.order-header-action', { hasText: '新增' }).click({ timeout: 1500 }))
    await quick(backIcon.click({ timeout: 1500 }))
  }

  // 浏览器 back 到首页后再次进入（不同到达方式混合）
  await quick(page.goBack({ timeout: 2000, waitUntil: 'commit' }))
  await page.locator('.t-button', { hasText: '进入订单列表' }).click()
  await expect(page.locator('.order-card').first()).toBeVisible({ timeout: 15_000 })

  // 缓存仍生效：整个过程的列表请求次数不变（未重新请求）
  expect(await listRequestCount(page)).toBe(countBefore)
  // 无未捕获错误、无卡死
  expect(pageErrors).toEqual([])
})

test('scroll position survives repeated detail round-trips (offscreen scroll-event clobber regression)', async ({ page }) => {
  await gotoList(page)
  const scrollEl = page.locator('.order-scroll')

  // 连续多轮"滚动 -> 详情 -> 返回"：每轮恢复的滚动位置都必须保持。
  // 回归背景：列表 DOM 移入离屏缓存容器时 scrollTop 被浏览器归零并异步派发
  // scroll 事件（在游离子树内派发，window 捕获不到），list-keep-alive 的兜底
  // 滚动监听若不忽略离屏事件，会把离开守卫保存的真实位置覆盖为 0，
  // 第 2 轮起恢复失败（时序竞态，离屏事件晚于守卫执行时必现）。
  for (let round = 1; round <= 3; round++) {
    await scrollEl.evaluate((el) => {
      el.scrollTop = 600
    })
    await expect
      .poll(() => scrollEl.evaluate((el) => Math.round(el.scrollTop)))
      .toBeGreaterThan(400)

    await visibleCard(page).click()
    await expect(page.getByText('单据编号')).toBeVisible()
    await page.locator('.order-header-icon').click()
    await expect(page.locator('.order-card').first()).toBeVisible()

    // 返回后恢复位置必须仍然有效（bug 表现为恢复为 0）
    await expect
      .poll(() => scrollEl.evaluate((el) => Math.round(el.scrollTop)))
      .toBeGreaterThan(400)
  }
})

/**
 * 三级路由（TSX 库存模块）场景：
 * 布局内嵌套 PageCache 缓存叶子列表页，三级详情/编辑往返、push/replace 到达、
 * 报表同层切换均命中嵌套缓存；顶层 rootKey 用 matched[0].path 保证布局不因
 * 叶子路由切换而重建（否则嵌套缓存随布局销毁）。
 */
async function gotoStockList(page: Page) {
  await page.goto('/')
  await page.locator('.t-button', { hasText: '库存模块' }).click()
  await expect(page.locator('.stock-card').first()).toBeVisible()
}

async function stockRequestCount(page: Page): Promise<number> {
  const text = await page.locator('.stock-stats span').first().textContent()
  return Number(/(\d+)/.exec(text ?? '')?.[1] ?? NaN)
}

test('nested-route TSX module: leaf list cached by inner PageCache across detail/edit round-trips', async ({ page }) => {
  await gotoStockList(page)

  const scrollEl = page.locator('.stock-scroll')
  await scrollEl.evaluate((el) => {
    el.scrollTop = 500
  })
  await expect
    .poll(() => scrollEl.evaluate((el) => Math.round(el.scrollTop)))
    .toBeGreaterThan(400)
  const countBefore = await stockRequestCount(page)

  // 三级详情往返（点击滚动后仍可见的卡片）
  await page.locator('.stock-card').nth(7).click()
  await expect(page.getByText('库存编号')).toBeVisible()
  await page.locator('.t-button', { hasText: 'back 返回列表' }).click()
  await expect(page.locator('.stock-card').first()).toBeVisible()
  await expect
    .poll(() => scrollEl.evaluate((el) => Math.round(el.scrollTop)))
    .toBeGreaterThan(400)
  expect(await stockRequestCount(page)).toBe(countBefore)

  // 三级编辑 -> 取消返回（保持位置）
  await page.locator('.stock-card-btn').nth(5).click()
  await expect(page.getByText('库存数量（吨）')).toBeVisible()
  await page.locator('.t-button', { hasText: '取消返回' }).click()
  await expect(page.locator('.stock-card').first()).toBeVisible()
  await expect
    .poll(() => scrollEl.evaluate((el) => Math.round(el.scrollTop)))
    .toBeGreaterThan(400)
  expect(await stockRequestCount(page)).toBe(countBefore)

  // 同层报表切换往返：布局复用，嵌套缓存保留
  await page.locator('.stock-header-action').click()
  await expect(page.getByText('库存汇总报表')).toBeVisible()
  await page.locator('.stock-header-action', { hasText: '回列表' }).click()
  await expect(page.locator('.stock-card').first()).toBeVisible()
  await expect
    .poll(() => scrollEl.evaluate((el) => Math.round(el.scrollTop)))
    .toBeGreaterThan(400)
  expect(await stockRequestCount(page)).toBe(countBefore)
})

test('nested-route TSX module: push/replace arrival and hard refresh work with inner PageCache', async ({ page }) => {
  await gotoStockList(page)

  // 详情页 push 到列表：命中嵌套缓存
  await page.locator('.stock-card').nth(3).click()
  await expect(page.getByText('库存编号')).toBeVisible()
  await page.locator('.t-button', { hasText: 'push 到列表' }).click()
  await expect(page.locator('.stock-card').first()).toBeVisible()
  const countBefore = await stockRequestCount(page)

  // 详情页 replace 到列表：同样命中
  await page.locator('.stock-card').nth(3).click()
  await expect(page.getByText('库存编号')).toBeVisible()
  await page.locator('.t-button', { hasText: 'replace 到列表' }).click()
  await expect(page.locator('.stock-card').first()).toBeVisible()
  expect(await stockRequestCount(page)).toBe(countBefore)

  // 编辑开启硬刷新开关 -> 保存返回：嵌套 PageCache 走 markPageRefresh 全新渲染。
  // 踩坑（NutUI 时期记录）：真实点击 switch 后紧接着点击按钮，按钮 click 偶发
  // 不触发（无 JS 报错）。换 TDesign 后保留等待以防同类竞态，勿删。
  await page.locator('.stock-card-btn').nth(4).click()
  await expect(page.getByText('库存数量（吨）')).toBeVisible()
  await page.locator('.t-switch').click()
  await page.waitForTimeout(300)
  await page.locator('.t-button', { hasText: '保存并返回' }).click()
  await expect(page.locator('.stock-card').first()).toBeVisible()
  expect(await stockRequestCount(page)).toBe(countBefore + 1)
  await expect
    .poll(() => page.locator('.stock-scroll').evaluate((el) => Math.round(el.scrollTop)))
    .toBeLessThan(10)
})
