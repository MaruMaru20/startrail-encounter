import { assets } from './embedded-assets.js';
import { create } from './desert-city-bg.js';

const canvas = document.getElementById('desert-city-background');
const backdrop = canvas.parentElement;

function showStaticScene() {
  canvas.classList.remove('is-ready');
  backdrop.classList.add('is-static');
}

if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
  showStaticScene();
} else {
  let scene;
  try {
    scene = create(canvas, {
      assetURL: (name) => assets[name],
      quality: 'auto',
      nearSpeed: 1.5,
      onReady() {
        scene.renderOnce();
        canvas.classList.add('is-ready');
        scene.start();
      },
    });
    canvas.addEventListener('webglcontextlost', () => {
      scene.dispose();
      showStaticScene();
    }, { once: true });
    scene.ready.catch(() => {
      if (canvas.classList.contains('is-ready')) return;
      scene.dispose();
      showStaticScene();
    });
  } catch (error) {
    showStaticScene();
    console.warn('星遇：使用靜態首頁背景。', error);
  }
}
