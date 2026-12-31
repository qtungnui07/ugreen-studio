"""Run after node scripts/showcase.cjs --v7. Requires Pillow and FFmpeg."""
import subprocess
from PIL import Image, ImageDraw, ImageFont

base = 'UGREEN-Studio-V7-1080p60'
font = ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf', 69)
small = ImageFont.truetype('C:/Windows/Fonts/arial.ttf', 34)
video = subprocess.Popen([
    'ffmpeg', '-v', 'error', '-y', '-i', base+'.mp4', '-f', 'rawvideo',
    '-pix_fmt', 'rgb24', '-s', '1920x1080', '-r', '60', '-i', '-',
    '-filter_complex', '[0:v]fade=out:st=19.7:d=0.3[v];[v][1:v]concat=n=2:v=1:a=0[out]',
    '-map', '[out]', '-map', '0:a', '-c:a', 'copy', '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '16', '-movflags', '+faststart',
    base+'-GitHub.mp4'], stdin=subprocess.PIPE)
for i in range(150):
    frame = Image.new('RGB', (1920, 1080), '#080a0e')
    draw = ImageDraw.Draw(frame)
    p = 1-(1-min(i/36, 1))**4
    draw.text((960, 452), 'GitHub', font=small, fill='#bdffd8', anchor='mm')
    draw.text((960, 545+46*(1-p)), 'github.com/qtungnui07/ugreen-studio',
              font=font, fill='#fafafd', anchor='mm')
    draw.rounded_rectangle((960-122*p, 635, 961+122*p, 639), 2, '#bdffd8')
    if i < 15:
        frame = Image.blend(Image.new('RGB', frame.size), frame, i/15)
    video.stdin.write(frame.tobytes())
video.stdin.close()
raise SystemExit(video.wait())
