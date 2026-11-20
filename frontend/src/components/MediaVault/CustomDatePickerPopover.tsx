import React, { useState, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, ChevronDown } from 'lucide-react';
import { VaultDateStat } from '../../types';

interface CustomDatePickerProps {
  selectedDate: string; // 'all' | 'today' | 'yesterday' | 'hom_kia' | 'YYYY-MM-DD'
  onSelectDate: (date: string) => void;
  datesList: VaultDateStat[];
}

export const CustomDatePickerPopover: React.FC<CustomDatePickerProps> = ({
  selectedDate,
  onSelectDate,
  datesList,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const containerRef = useRef<HTMLDivElement>(null);

  // Sync year/month with selected date if ISO
  useEffect(() => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) {
      const [y, m] = selectedDate.split('-').map(Number);
      setYear(y);
      setMonth(m - 1);
    }
  }, [selectedDate]);

  // Click outside to close
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const postDatesMap: Record<string, number> = {};
  datesList.forEach((d) => {
    postDatesMap[d.date] = d.count;
  });

  const changeMonth = (delta: number, e: React.MouseEvent) => {
    e.stopPropagation();
    let nm = month + delta;
    let ny = year;
    if (nm < 0) {
      nm = 11;
      ny--;
    } else if (nm > 11) {
      nm = 0;
      ny++;
    }
    setMonth(nm);
    setYear(ny);
  };

  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const firstDayOfWeek = (new Date(year, month, 1).getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, month, 0).getDate();

  // Trailing previous month days
  const prevCells = [];
  for (let i = firstDayOfWeek - 1; i >= 0; i--) {
    prevCells.push(daysInPrevMonth - i);
  }

  // Next trailing days
  const totalCellsSoFar = firstDayOfWeek + daysInMonth;
  const remainingCells = (totalCellsSoFar <= 35 ? 35 : 42) - totalCellsSoFar;
  const nextCells = [];
  for (let d = 1; d <= remainingCells; d++) {
    nextCells.push(d);
  }

  // Month summary count
  const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
  let monthTotal = 0;
  let monthDays = 0;
  Object.keys(postDatesMap).forEach((k) => {
    if (k.startsWith(prefix)) {
      monthTotal += postDatesMap[k] || 0;
      monthDays++;
    }
  });

  const getTriggerLabel = () => {
    if (selectedDate === 'all' || !selectedDate) return 'Chọn ngày: dd/mm/yyyy';
    if (selectedDate === 'today') return 'Hôm Nay';
    if (selectedDate === 'yesterday') return 'Hôm Qua';
    if (selectedDate === 'hom_kia') return 'Hôm Kia';
    if (/^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) {
      const [y, m, d] = selectedDate.split('-');
      return `${d}/${m}/${y}`;
    }
    return selectedDate;
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 bg-slate-900 border border-slate-700/80 hover:border-indigo-400 rounded-xl px-3.5 py-1.5 transition shadow-sm cursor-pointer group text-slate-200 hover:text-white"
        title="Mở lịch chọn ngày"
      >
        <CalendarIcon className="w-4 h-4 text-indigo-400 shrink-0 group-hover:scale-110 transition-transform" />
        <span className="text-xs sm:text-sm font-semibold">{getTriggerLabel()}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 group-hover:text-white transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 top-full mt-2 z-50 w-80 sm:w-[22rem] bg-slate-900/95 backdrop-blur-xl border border-slate-700/90 rounded-2xl p-3.5 shadow-2xl shadow-black/80 flex flex-col gap-3 animate-in fade-in zoom-in-95 duration-150"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-1">
            <button
              type="button"
              onClick={(e) => changeMonth(-1, e)}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white transition"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="text-xs sm:text-sm font-bold text-white tracking-wide">
              Tháng {month + 1} / {year}
            </div>
            <button
              type="button"
              onClick={(e) => changeMonth(1, e)}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white transition"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Weekdays */}
          <div className="grid grid-cols-7 gap-1 text-center font-bold text-[11px] text-slate-400 border-b border-slate-800 pb-1.5 select-none">
            <span>T2</span>
            <span>T3</span>
            <span>T4</span>
            <span>T5</span>
            <span>T6</span>
            <span className="text-indigo-300">T7</span>
            <span className="text-rose-400">CN</span>
          </div>

          {/* Grid */}
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium">
            {/* Prev month days */}
            {prevCells.map((d, idx) => (
              <button
                key={`prev-${idx}`}
                type="button"
                onClick={(e) => changeMonth(-1, e)}
                className="h-11 rounded-xl text-slate-600 opacity-40 hover:opacity-80 hover:bg-slate-800 transition flex flex-col items-center justify-center select-none text-[11px]"
              >
                {d}
              </button>
            ))}

            {/* Current month days */}
            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
              const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
              const hasPosts = postDatesMap[iso] !== undefined;
              const count = postDatesMap[iso] || 0;
              const isToday = iso === todayStr;
              const isSelected = selectedDate === iso || (selectedDate === 'today' && isToday);

              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => {
                    onSelectDate(iso);
                    setIsOpen(false);
                  }}
                  className={`h-11 rounded-xl transition flex flex-col items-center justify-center gap-0.5 relative select-none text-xs font-semibold ${
                    isSelected
                      ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white font-bold shadow-md shadow-indigo-600/30 ring-1 ring-indigo-400'
                      : isToday
                      ? 'text-indigo-300 font-bold bg-indigo-500/10 hover:bg-indigo-500/20 ring-1 ring-indigo-500/40'
                      : hasPosts
                      ? 'text-white bg-emerald-500/[0.07] hover:bg-emerald-500/15 ring-1 ring-emerald-500/25'
                      : 'text-slate-200 hover:text-white hover:bg-slate-800/90'
                  }`}
                  title={hasPosts ? `${count} bài viết đã lưu` : undefined}
                >
                  <span className="leading-none">{day}</span>
                  {hasPosts && (
                    <span
                      className={`text-[9px] leading-none font-bold font-mono px-1 py-[2px] rounded-md border whitespace-nowrap ${
                        isSelected
                          ? 'bg-white/25 text-white border-white/30'
                          : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      }`}
                    >
                      {count} bài
                    </span>
                  )}
                </button>
              );
            })}

            {/* Next month days */}
            {nextCells.map((d, idx) => (
              <button
                key={`next-${idx}`}
                type="button"
                onClick={(e) => changeMonth(1, e)}
                className="h-11 rounded-xl text-slate-600 opacity-40 hover:opacity-80 hover:bg-slate-800 transition flex flex-col items-center justify-center select-none text-[11px]"
              >
                {d}
              </button>
            ))}
          </div>

          {/* Month summary */}
          <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400 select-none">
            {monthTotal > 0 ? (
              <>
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span>
                  Tháng này: <b className="text-emerald-300 font-mono">{monthTotal} bài</b> trong{' '}
                  <b className="text-white font-mono">{monthDays} ngày</b>
                </span>
              </>
            ) : (
              <span className="text-slate-500">Tháng này chưa có bài nào</span>
            )}
          </div>

          {/* Bottom quick actions */}
          <div className="flex items-center justify-between border-t border-slate-800 pt-2 px-1">
            <button
              type="button"
              onClick={() => {
                onSelectDate('today');
                setIsOpen(false);
              }}
              className="text-xs text-indigo-400 hover:text-indigo-300 font-semibold"
            >
              Hôm nay
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onSelectDate('all');
                  setIsOpen(false);
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
              >
                Xem tất cả
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white text-xs font-semibold"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
