import { expect, test } from '@playwright/test';

test.describe('RV-Sight End-to-End Verification', () => {
  test('Load-Use preset Auto-Schedule reduces cycles 15->13, stalls 2->0, and shows Equivalence Verified', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await expect(page.locator('#preset-load-use')).toBeVisible();

    await page.locator('#btn-auto-optimize').click();
    const report = page.locator('#optimization-report-card');
    await expect(report).toBeVisible();
    await expect(report).toContainText('Equivalence Verified');
    await expect(report).toContainText('13.3% Faster');
    await expect(report).toContainText('15');
    await expect(report).toContainText('13');
    await expect(report).toContainText('2');
    await expect(report).toContainText('0');
    await expect(report).toContainText('1.67');
    await expect(report).toContainText('1.44');

    // Apply schedule and verify live stalls drop to 0
    await page.locator('#btn-apply-optimize').click();
    await expect(page.locator('header')).toContainText('0 / 0');
    await expect(page.locator('header')).toContainText('1.44');
    expect(consoleErrors).toEqual([]);
  });

  test('Waveform viewer modal renders real IEEE 1364 clk and reg_x1 digital waveforms', async ({
    page,
  }) => {
    await page.goto('/');
    await page.locator('#btn-preview-vcd').click();

    const modal = page.locator('#vcd-waveform-modal');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('IEEE 1364 .VCD Waveform Viewer');
    await expect(modal).toContainText('clk');
    await expect(modal).toContainText('reg_x1');
    await expect(modal.locator('svg path').first()).toBeVisible();

    // Verify Raw IEEE 1364 source view
    await page.locator('#btn-vcd-tab-raw').click();
    await expect(modal.locator('pre')).toContainText('$timescale');
    await expect(modal.locator('pre')).toContainText('$enddefinitions $end');
  });

  test('RV32I Base ISA preset executes cleanly with ECALL halt and real RV32I HEX machine code', async ({
    page,
  }) => {
    await page.goto('/');
    await page.locator('#preset-rv32i-base').click();
    await expect(page.locator('#badge-halt-reason')).toContainText('HALT: ECALL');

    await page.locator('#btn-toggle-hex').click();
    const hexColumn = page.locator('[aria-label="Assembled 32-bit machine code"]');
    await expect(hexColumn).toContainText('0x123450B7'); // LUI x1, 0x12345
    await expect(hexColumn).toContainText('0x00001117'); // AUIPC x2, 0x1
    await expect(hexColumn).toContainText('0x00000073'); // ECALL
    await expect(hexColumn).toContainText('0x000E0067'); // JALR x0, 0(t3)
  });
});
