"""첫 실행 안내. 연동 프로그램 다음의 LD플레이어·미소 단계를 보여 준다."""
from __future__ import annotations

import queue
import threading
import tkinter as tk
from collections.abc import Callable
from tkinter import messagebox, ttk

from desktop.config import APP_DATA_DIR, ensure_app_data
from desktop.pc_check import inspect_pc
from desktop.sdk_setup import install_packages, setup_needs_resume

_STEPS = (
    '1. 연동 프로그램 설치 — 이 PC에 설치되어 있습니다.',
    '2. LD플레이어 설치 — 없으면 공식 설치 파일을 받아 설치 창을 엽니다. 「설치」를 눌러 주세요.',
    '3. 자동 설정 — 꺼져 있을 때 화면 900×1600 과 ADB 로컬 연결을 맞춘 뒤 켭니다.',
    '4. 미소 — Play 스토어에서 설치하고 로그인합니다. 로그인은 사람이 합니다.',
    '5. 텔레CRM에서 「채팅 목록 열기」를 누릅니다.',
)


def run_setup_wizard() -> bool:
    root = tk.Tk()
    root.title('청소비서 미소 연동')
    root.geometry('520x360')
    root.resizable(False, False)
    done = {'ok': False}
    resuming = setup_needs_resume()
    status = tk.StringVar(master=root, value='ADB를 이어서 준비합니다.' if resuming else 'PC 상태를 확인하는 중…')
    percent = tk.StringVar(master=root, value='0%')
    bar_row = tk.Frame(root)
    tk.Label(root, textvariable=status, justify='left', wraplength=480, anchor='w').pack(fill='x', padx=16, pady=(16, 8))
    bar_row.pack(fill='x', padx=16, pady=8)
    bar = ttk.Progressbar(bar_row, maximum=100, mode='determinate')
    bar.pack(side='left', fill='x', expand=True)
    tk.Label(bar_row, textvariable=percent, width=5, anchor='e').pack(side='right', padx=(8, 0))
    ui_queue: queue.Queue[Callable[[], object]] = queue.Queue()

    def poll_ui() -> None:
        while True:
            try:
                fn = ui_queue.get_nowait()
            except queue.Empty:
                break
            fn()
        try:
            root.after(50, poll_ui)
        except tk.TclError:
            pass

    def set_progress(text: str, value: float) -> None:
        pct = max(0, min(100, int(round(value * 100))))
        ui_queue.put(lambda text=text, pct=pct: (status.set(text), percent.set(f'{pct}%'), bar.configure(value=pct)))

    def on_main(fn: Callable[[], object]) -> object:
        finished = threading.Event()
        box: dict[str, object] = {}

        def wrapped() -> None:
            try:
                box['value'] = fn()
            finally:
                finished.set()

        ui_queue.put(wrapped)
        finished.wait()
        return box.get('value')

    def work() -> None:
        try:
            ensure_app_data()
            check = inspect_pc(str(APP_DATA_DIR))
            set_progress(check.message, 0.05)
            if not check.disk_ok:
                on_main(lambda: messagebox.showwarning('PC 점검', check.message, parent=root))
                return
            install_packages(set_progress)
            from automation.ldplayer import discover_install_dir
            from automation.ldplayer_install import request_install

            found, _how = discover_install_dir()
            if found is None:
                set_progress('LD플레이어 설치 파일을 받기 시작했습니다.', 0.8)
                request_install()
            else:
                set_progress('LD플레이어가 설치되어 있습니다.', 0.85)
            done['ok'] = True
            guide = '\n'.join(_STEPS)
            on_main(lambda: messagebox.showinfo('미소 연동 준비', guide, parent=root))
        except Exception as exc:
            on_main(lambda message=str(exc): messagebox.showerror('준비 실패', message, parent=root))
        finally:
            ui_queue.put(root.destroy)

    root.after(50, poll_ui)
    threading.Thread(target=work, daemon=True).start()
    root.mainloop()
    return done['ok']
