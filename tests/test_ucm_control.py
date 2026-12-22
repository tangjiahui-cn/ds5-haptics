import asyncio
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

if "decky" not in sys.modules:
    decky_stub = types.ModuleType("decky")
    decky_stub.DECKY_PLUGIN_DIR = str(ROOT)
    decky_stub.logger = types.SimpleNamespace(
        info=lambda *args, **kwargs: None,
        error=lambda *args, **kwargs: None,
    )
    sys.modules["decky"] = decky_stub

import main
import mhwild_haptics as haptics_engine


def write_originals(directory, names=None):
    for name in names or haptics_engine.UCM_FILES:
        (directory / name).write_text(f"original-{name}", encoding="utf-8")


class UcmFileLogicTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp_dir.cleanup)
        self.directory = Path(self.temp_dir.name)
        write_originals(self.directory)

    def test_close_moves_originals_to_backups(self):
        ok, error = haptics_engine.ucm_close_files(self.directory)

        self.assertTrue(ok, error)
        self.assertEqual(haptics_engine.ucm_originals(self.directory), [])
        self.assertEqual(
            haptics_engine.ucm_backups(self.directory),
            list(haptics_engine.UCM_FILES),
        )

    def test_close_does_not_error_when_backup_already_exists(self):
        for name in haptics_engine.UCM_FILES:
            (self.directory / f"{name}.bak").write_text("old-backup", encoding="utf-8")

        ok, error = haptics_engine.ucm_close_files(self.directory)

        self.assertTrue(ok, error)
        self.assertEqual(haptics_engine.ucm_originals(self.directory), [])
        for name in haptics_engine.UCM_FILES:
            self.assertEqual(
                (self.directory / f"{name}.bak").read_text(encoding="utf-8"),
                f"original-{name}",
            )

    def test_close_skips_missing_originals(self):
        (self.directory / haptics_engine.UCM_FILES[1]).unlink()

        ok, error = haptics_engine.ucm_close_files(self.directory)

        self.assertTrue(ok, error)
        self.assertEqual(haptics_engine.ucm_originals(self.directory), [])

    def test_rollback_restores_originals(self):
        ok, error = haptics_engine.ucm_close_files(self.directory)
        self.assertTrue(ok, error)

        ok, error = haptics_engine.ucm_rollback_files(self.directory)

        self.assertTrue(ok, error)
        self.assertEqual(
            haptics_engine.ucm_originals(self.directory),
            list(haptics_engine.UCM_FILES),
        )
        self.assertEqual(haptics_engine.ucm_backups(self.directory), [])

    def test_rollback_reports_missing_backup(self):
        ok, error = haptics_engine.ucm_close_files(self.directory)
        self.assertTrue(ok, error)
        (self.directory / f"{haptics_engine.UCM_FILES[0]}.bak").unlink()

        ok, error = haptics_engine.ucm_rollback_files(self.directory)

        self.assertFalse(ok)
        self.assertEqual(error, "回滚失败：.bak不存在")

    def test_restore_requires_all_backups_without_changing_files(self):
        ok, error = haptics_engine.ucm_close_files(self.directory)
        self.assertTrue(ok, error)
        (self.directory / f"{haptics_engine.UCM_FILES[1]}.bak").unlink()

        ok, error = haptics_engine.ucm_restore_files(self.directory)

        self.assertFalse(ok)
        self.assertEqual(error, ".bak不存在")
        self.assertEqual(haptics_engine.ucm_originals(self.directory), [])
        self.assertEqual(
            haptics_engine.ucm_backups(self.directory),
            [haptics_engine.UCM_FILES[0]],
        )

    def test_restore_restores_originals(self):
        ok, error = haptics_engine.ucm_close_files(self.directory)
        self.assertTrue(ok, error)

        ok, error = haptics_engine.ucm_restore_files(self.directory)

        self.assertTrue(ok, error)
        self.assertEqual(
            haptics_engine.ucm_originals(self.directory),
            list(haptics_engine.UCM_FILES),
        )
        self.assertEqual(haptics_engine.ucm_backups(self.directory), [])


class PluginUcmOperationTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp_dir.cleanup)
        self.directory = Path(self.temp_dir.name)
        write_originals(self.directory)
        self.original_ucm_dir = haptics_engine.UCM_DIR
        haptics_engine.UCM_DIR = self.directory
        self.addCleanup(setattr, haptics_engine, "UCM_DIR", self.original_ucm_dir)
        self.plugin = main.Plugin()
        self.plugin._current = None
        self.plugin._ucm_operation_id = 0

    def set_status_channels(self, values):
        seq = iter(values)
        last = values[-1]

        async def fake_status():
            try:
                value = next(seq)
            except StopIteration:
                value = last
            return {"sink_channels": value, "streams": [], "snapshot": None}

        self.plugin._status = fake_status

    async def test_close_already_4ch_skips_restart(self):
        self.set_status_channels([4])
        with patch.object(main, "_restart_audio_services") as restart:
            result = await self.plugin.close_ucm()

        self.assertTrue(result["ok"])
        restart.assert_not_called()
        self.assertEqual(haptics_engine.ucm_originals(self.directory), [])

    async def test_close_waits_for_4ch_after_restart(self):
        self.set_status_channels([2, 4])
        with (
            patch.object(main, "_restart_audio_services", return_value=(True, "")) as restart,
            patch.object(main, "UCM_CLOSE_TIMEOUT", 0.2),
            patch.object(main, "UCM_CHANNEL_POLL_INTERVAL", 0.005),
        ):
            result = await self.plugin.close_ucm()

        self.assertTrue(result["ok"])
        restart.assert_called_once()
        self.assertEqual(haptics_engine.ucm_originals(self.directory), [])

    async def test_close_timeout_rolls_back_files(self):
        self.set_status_channels([2])
        with (
            patch.object(main, "_restart_audio_services", return_value=(True, "")) as restart,
            patch.object(main, "UCM_CLOSE_TIMEOUT", 0.05),
            patch.object(main, "UCM_CHANNEL_POLL_INTERVAL", 0.005),
        ):
            result = await self.plugin.close_ucm()

        self.assertFalse(result["ok"])
        self.assertIn("已恢复 UCM 文件", result["error"])
        restart.assert_called_once()
        self.assertEqual(
            haptics_engine.ucm_originals(self.directory),
            list(haptics_engine.UCM_FILES),
        )

    async def test_close_timeout_missing_backup_reports_rollback_failure(self):
        self.set_status_channels([2])
        with (
            patch.object(main, "_restart_audio_services", return_value=(True, "")),
            patch.object(main, "UCM_CLOSE_TIMEOUT", 0.02),
            patch.object(main, "UCM_CHANNEL_POLL_INTERVAL", 0.002),
            patch.object(
                haptics_engine,
                "ucm_rollback_files",
                return_value=(False, "回滚失败：.bak不存在"),
            ),
        ):
            result = await self.plugin.close_ucm()

        self.assertFalse(result["ok"])
        self.assertEqual(result["error"], "回滚失败：.bak不存在")

    async def test_game_running_rejects_close_and_restore(self):
        self.plugin._current = {"appid": "1", "name": "Test Game"}
        close_result = await self.plugin.close_ucm()
        restore_result = await self.plugin.restore_ucm()

        self.assertFalse(close_result["ok"])
        self.assertEqual(close_result["error"], "退出游戏后切换")
        self.assertFalse(restore_result["ok"])
        self.assertEqual(restore_result["error"], "退出游戏后切换")
        self.assertEqual(
            haptics_engine.ucm_originals(self.directory),
            list(haptics_engine.UCM_FILES),
        )

    async def test_restore_success_returns_to_entry_state(self):
        ok, error = haptics_engine.ucm_close_files(self.directory)
        self.assertTrue(ok, error)
        self.set_status_channels([2])
        with patch.object(main, "_restart_audio_services") as restart:
            result = await self.plugin.restore_ucm()

        self.assertTrue(result["ok"])
        restart.assert_not_called()
        self.assertEqual(result["ucm"]["originals"], list(haptics_engine.UCM_FILES))
        self.assertEqual(result["ucm"]["backups"], [])

    async def test_restore_missing_backup_is_error(self):
        ok, error = haptics_engine.ucm_close_files(self.directory)
        self.assertTrue(ok, error)
        (self.directory / f"{haptics_engine.UCM_FILES[0]}.bak").unlink()
        self.set_status_channels([2])

        result = await self.plugin.restore_ucm()

        self.assertFalse(result["ok"])
        self.assertEqual(result["error"], ".bak不存在")
        self.assertEqual(result["ucm"]["originals"], [])

    async def test_get_ui_state_includes_ucm_payload(self):
        self.set_status_channels([4])

        async def fake_profiles():
            return {}

        self.plugin._profiles = fake_profiles
        state = await self.plugin.get_ui_state()

        self.assertEqual(state["ucm"]["originals"], list(haptics_engine.UCM_FILES))
        self.assertEqual(state["ucm"]["backups"], [])
        self.assertEqual(state["ucm"]["sink_channels"], 4)

    async def test_repeat_click_while_waiting_reissues_restart(self):
        self.set_status_channels([2])
        with (
            patch.object(main, "_restart_audio_services", return_value=(True, "")) as restart,
            patch.object(main, "UCM_CLOSE_TIMEOUT", 0.3),
            patch.object(main, "UCM_CHANNEL_POLL_INTERVAL", 0.01),
        ):
            first = asyncio.create_task(self.plugin.close_ucm())
            for _ in range(100):
                if restart.call_count >= 1:
                    break
                await asyncio.sleep(0.005)
            self.assertGreaterEqual(restart.call_count, 1)

            second = asyncio.create_task(self.plugin.close_ucm())
            for _ in range(100):
                if restart.call_count >= 2:
                    break
                await asyncio.sleep(0.005)
            self.assertGreaterEqual(restart.call_count, 2)

            first_result = await asyncio.wait_for(first, timeout=1)
            second_result = await asyncio.wait_for(second, timeout=1)

        self.assertTrue(first_result.get("superseded"))
        self.assertFalse(second_result["ok"])
        self.assertIn("已恢复 UCM 文件", second_result["error"])

    async def test_old_operation_result_is_ignored_after_new_click(self):
        first_status_waiting = asyncio.Event()
        release_first_status = asyncio.Event()
        calls = 0

        async def fake_status():
            nonlocal calls
            calls += 1
            if calls == 1:
                first_status_waiting.set()
                await release_first_status.wait()
            return {"sink_channels": 4, "streams": [], "snapshot": None}

        self.plugin._status = fake_status

        async def first_close():
            return await self.plugin.close_ucm()

        first_task = asyncio.create_task(first_close())
        await asyncio.wait_for(first_status_waiting.wait(), timeout=1)
        second_task = asyncio.create_task(self.plugin.close_ucm())
        second = await asyncio.wait_for(second_task, timeout=1)
        release_first_status.set()
        first = await asyncio.wait_for(first_task, timeout=1)

        self.assertTrue(second["ok"])
        self.assertFalse(first["ok"])
        self.assertTrue(first.get("superseded"))
        self.assertTrue(second["ok"])


if __name__ == "__main__":
    unittest.main()
