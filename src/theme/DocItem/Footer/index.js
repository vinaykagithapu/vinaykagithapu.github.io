import React from 'react';
import DocItemFooter from '@theme-original/DocItem/Footer';
import {MarkComplete} from '@site/src/components/Progress';

export default function DocItemFooterWrapper(props) {
  return (
    <>
      <DocItemFooter {...props} />
      <MarkComplete />
    </>
  );
}
