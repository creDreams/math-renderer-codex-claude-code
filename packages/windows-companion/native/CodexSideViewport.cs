using System;
using System.Collections.Generic;
using System.Drawing;
using System.Text.RegularExpressions;
using System.Windows.Automation;
using System.Windows.Automation.Text;

namespace AgentMath {
    // Codex /btw splits one TermControl into two application columns. Ask UIA
    // for the actual divider and text endpoints; UTF-16 offsets are not cells.
    internal sealed class CodexSideViewport {
        private sealed class Split { public string Left, Right; public int X, Width; }
        private readonly Dictionary<string, Split> cache = new Dictionary<string, Split>();
        private readonly Queue<string> order = new Queue<string>();
        internal static bool HasHeader(string[] lines) {
            return lines.Length > 0 && Regex.IsMatch(lines[0], @"│[^\r\n]*×[^\r\n]*\+\s*[›»]\s*$");
        }
        internal bool Read(TextPattern pattern, TextPatternRange visible, string[] lines, List<Rectangle> rows,
            out string[] output, out List<Rectangle> bounds, out PanelRange[] panels) {
            output = lines; bounds = rows; panels = null;
            if (!HasHeader(lines) || rows.Count < 4) return false;
            var search = visible.Clone(); TextPatternRange divider = null; System.Windows.Rect rect = new System.Windows.Rect();
            for (int i = 0; i < 40; i++) {
                var found = search.FindText("│", false, false);
                if (found == null || found.GetText(1) != "│") break;
                var boxes = found.GetBoundingRectangles();
                if (boxes.Length == 1 && Math.Abs(boxes[0].Top - rows[0].Top) <= 1) {
                    // WT 1.24 FindText can include the following cell. Obtain
                    // the precise character through its actual screen point.
                    found = pattern.RangeFromPoint(new System.Windows.Point(boxes[0].Left + 1, boxes[0].Top + boxes[0].Height / 2));
                    found.ExpandToEnclosingUnit(TextUnit.Character);
                    boxes = found.GetBoundingRectangles();
                    if (found.GetText(8) != "│" || boxes.Length != 1) return false;
                    var tail = found.Clone(); tail.MoveEndpointByRange(TextPatternRangeEndpoint.End, visible, TextPatternRangeEndpoint.End);
                    if (Regex.IsMatch(tail.GetText(1024).Split('\n')[0].TrimEnd(), @"^│[^\r\n]*×[^\r\n]*\+\s*[›»]\s*$")) {
                        divider = found; rect = boxes[0]; break;
                    }
                }
                search.MoveEndpointByRange(TextPatternRangeEndpoint.Start, found, TextPatternRangeEndpoint.End);
            }
            if (divider == null || rect.Width < 1 || rect.Left - rows[0].Left < 80 || rows[0].Right - rect.Right < 80) return false;
            var left = new List<string>(); var right = new List<string>();
            var leftRows = new List<Rectangle>(); var rightRows = new List<Rectangle>();
            for (int row = 0; row < rows.Count; row++) {
                string key = rows[row].X + ":" + rows[row].Width + ":" + rows[row].Height + ":" + rect.Left + ":" + rect.Width + "\0" + lines[row];
                Split split;
                if (!cache.TryGetValue(key, out split)) {
                    var glyph = pattern.RangeFromPoint(new System.Windows.Point(rect.Left + rect.Width / 2, rows[row].Top + rows[row].Height / 2.0));
                    glyph.ExpandToEnclosingUnit(TextUnit.Character);
                    var box = glyph.GetBoundingRectangles();
                    if (glyph.GetText(8) != "│" || box.Length != 1 || Math.Abs(box[0].X - rect.X) > 1 ||
                        Math.Abs(box[0].Y - rows[row].Y) > 1 || Math.Abs(box[0].Width - rect.Width) > 1) return false;
                    var line = glyph.Clone(); line.ExpandToEnclosingUnit(TextUnit.Line);
                    var before = line.Clone(); before.MoveEndpointByRange(TextPatternRangeEndpoint.End, glyph, TextPatternRangeEndpoint.Start);
                    var after = line.Clone(); after.MoveEndpointByRange(TextPatternRangeEndpoint.Start, glyph, TextPatternRangeEndpoint.End);
                    string a = before.GetText(65537).TrimEnd('\r', '\n'), b = after.GetText(65537).TrimEnd('\r', '\n');
                    if ((a + "│" + b).TrimEnd() != lines[row].TrimEnd()) return false;
                    split = new Split { Left = a, Right = b, X = (int)Math.Ceiling(rect.Right), Width = (int)Math.Floor(rect.Left) };
                    if (order.Count >= 1024) cache.Remove(order.Dequeue());
                    cache[key] = split; order.Enqueue(key);
                }
                left.Add(split.Left.TrimEnd()); right.Add(split.Right.TrimEnd());
                leftRows.Add(Rectangle.FromLTRB(rows[row].Left, rows[row].Top, split.Width, rows[row].Bottom));
                rightRows.Add(Rectangle.FromLTRB(split.X, rows[row].Top, rows[row].Right, rows[row].Bottom));
            }
            // The independently visible input frames distinguish a real side
            // chat from a diagram, table, quoted transcript or tool output.
            if (!left.Exists(line => line.StartsWith("› ")) || !right.Exists(line => line.StartsWith("› "))) return false;
            left.AddRange(right); leftRows.AddRange(rightRows);
            output = left.ToArray(); bounds = leftRows;
            panels = new[] { new PanelRange { startRow = 0, endRow = rows.Count - 1, width = leftRows[0].Width },
                new PanelRange { startRow = rows.Count, endRow = 2 * rows.Count - 1, width = rightRows[0].Width } };
            return true;
        }
    }
}
