# SPEC-001 ชิ้นส่วนแผนภาพเคลื่อนไหว

เกณฑ์รับงานของสิ่งที่ใช้อยู่จริง เขียนย้อนหลัง 2026-12-31 จาก `PRODUCT.md` และการทดสอบที่มี ไม่ได้เพิ่มความต้องการใหม่

แพ็กเกจ React ที่เว็บอื่นติดตั้งจาก GitHub

## เกณฑ์รับงาน (acceptance criteria)

| ข้อ | ต้องเป็นจริง | พิสูจน์ด้วย |
|---|---|---|
| AC-01 | เริ่มเล่นเมื่อเห็นบนจอ | `tests/client.test.tsx`: "waits until the diagram is on screen, then moves a step at a time" |
| AC-02 | ปิดการเล่นเองได้ | `tests/client.test.tsx`: "does not start with autoPlay={false}" |
| AC-03 | เลื่อนทีละขั้นด้วยลูกศรได้ | `tests/client.test.tsx`: "arrows step forward and back, wrapping round" |
| AC-04 | อ่านคำอธิบายเฉพาะตอนไม่ได้เล่น | `tests/client.test.tsx`: "reads the caption out only when not playing" |
| AC-05 | จุดที่เสียมีชื่อให้โปรแกรมอ่านจอ | `tests/monitor.test.tsx`: "names the broken nodes for screen readers" |
| AC-06 | จอกว้างวางข้างกัน จอแคบเรียงลง | `tests/ssr.test.tsx`: "puts nodes on the grid: side by side when wide, stacked when narrow" |
| AC-07 | เลื่อนหน้าเว็บด้วยล้อเมาส์ไม่ติดแผนภาพ | `tests/monitor.test.tsx`: "zooms with Ctrl + wheel at the pointer, but lets a plain wheel scroll the page" |
| AC-08 | หลายแผนภาพในหน้าเดียวไม่ชนกัน | `tests/ssr.test.tsx`: "keeps marker ids unique across pictures and diagrams, and safe inside url(#...)" |

## นอกขอบเขต

การแก้ไขแผนภาพโดยผู้ใช้ และแผนภาพขนาดใหญ่ที่ต้องจัดวางอัตโนมัติ
