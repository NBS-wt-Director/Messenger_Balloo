// Route: /blog-post — отдельный пост блога (тик. 1797663659, G-2)
// Параметры: postId (обязателен), postTitle.

import React from 'react';
import BlogScreen from '../src/screens/BlogScreen';
import { useExpoNavigation } from '../src/router/expoNavigation';

// Отдельного экрана поста в src/screens нет — BlogScreen рендерит ленту и
// открывает пост сам (так же делает src/router/index.tsx: BlogPost → BlogScreen).
export default function BlogPostRoute() {
  const navigation = useExpoNavigation();
  return <BlogScreen navigation={navigation} />;
}